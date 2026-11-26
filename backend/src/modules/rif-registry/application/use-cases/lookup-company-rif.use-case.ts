import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '@shared/application/use-case';
import {
  ITransactionManager,
  TRANSACTION_MANAGER,
} from '@shared/application/ports/transaction-manager.interface';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  IClock,
  ID_GENERATOR,
  IIdGenerator,
} from '@shared/application/ports/ports';
import { DomainEvent, DomainEventBus, hasValidRifCheckDigit, Rif } from '@shared/domain';
import { LookupCompanyRifDto } from '../dto';
import {
  CAPTCHA_SESSION_STORE,
  ICaptchaSessionStore,
  IRifRegistryCache,
  IRifRegistryProvider,
  IRifRegistryRepository,
  RIF_REGISTRY_CACHE,
  RIF_REGISTRY_CONFIG,
  RIF_REGISTRY_PROVIDER,
  RIF_REGISTRY_REPOSITORY,
  RifRegistryConfig,
} from '../ports';
import {
  CompanyRifLookupDeferredEvent,
  CompanyRifVerifiedEvent,
  isJuridicalRif,
  JuridicalRifRequiredError,
  RifRegistryOutcome,
  RifRegistryResult,
  RifRegistrySnapshot,
  toSnapshot,
} from '../../domain';

export interface LookupCompanyRifInput {
  readonly dto: LookupCompanyRifDto;
  readonly ipHash: string;
}
export interface LookupCompanyRifResult {
  readonly lookupId: string;
  readonly rif: string;
  readonly outcome: RifRegistryOutcome;
  readonly legalName: string | null;
  readonly registro: string | null;
  /** true ⇒ el cliente debe pedir una imagen nueva en GET /rif-registry/captcha. */
  readonly needNewCaptcha: boolean;
  readonly expiresAt: number;
  readonly fromCache: boolean;
}

/**
 * Paso 3: consulta el RIF JURÍDICO reutilizando la sesión CAPTCHA activa.
 * 1 CAPTCHA resuelto ⇒ N consultas mientras el JSESSIONID no caduque.
 *
 * Sin bucle de reintentos: si el código no coincide se INVALIDA la sesión y se
 * pide una imagen nueva. Si el sitio está en cooldown se devuelve el último
 * dato FOUND cacheado ("replicación de datos" del foro) antes de dar UNAVAILABLE.
 * HTTP siempre FUERA de runInTransaction(); auditoría + Outbox DENTRO.
 */
@Injectable()
export class LookupCompanyRifUseCase
  implements UseCase<LookupCompanyRifInput, LookupCompanyRifResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(RIF_REGISTRY_CONFIG) private readonly config: RifRegistryConfig,
    @Inject(RIF_REGISTRY_PROVIDER) private readonly provider: IRifRegistryProvider,
    @Inject(RIF_REGISTRY_CACHE) private readonly cache: IRifRegistryCache,
    @Inject(RIF_REGISTRY_REPOSITORY) private readonly repository: IRifRegistryRepository,
    @Inject(CAPTCHA_SESSION_STORE) private readonly sessions: ICaptchaSessionStore,
  ) {}

  public async execute(input: LookupCompanyRifInput): Promise<LookupCompanyRifResult> {
    const rif = Rif.create(input.dto.rif).value;
    if (!isJuridicalRif(rif)) throw new JuridicalRifRequiredError();

    const cached = await this.cache.getCached(rif);
    if (cached !== null) return this.publishLookupId(cached);

    // Validación local del DV (regla SENIAT), sin red.
    if (!hasValidRifCheckDigit(rif)) {
      const snapshot = toSnapshot(this.local(rif, RifRegistryOutcome.INVALID));
      await this.audit(snapshot, input.ipHash);
      return this.publishLookupId(snapshot);
    }

    if (await this.cache.isCoolingDown()) {
      // Replicación: si ya teníamos el dato, lo servimos aunque el sitio esté caído.
      const last = await this.repository.findLatestForRif(rif);
      return this.publishLookupId(
        last ?? toSnapshot(this.local(rif, RifRegistryOutcome.UNAVAILABLE)),
      );
    }

    // Con SENIAT_ENABLED=false el provider es Null* ⇒ UNAVAILABLE y CERO fetch.
    // Sin sesión activa el adaptador responde CAPTCHA_REQUIRED y CERO fetch.
    const active = await this.sessions.findActive();
    const captcha = active === null ? null : { code: active.code, cookies: active.cookies };
    const lookup = await this.provider.lookup(rif, captcha);

    if (lookup.outcome === RifRegistryOutcome.CAPTCHA_REQUIRED && active !== null) {
      // Código no coincidió ⇒ INVALIDAR, jamás reintentar en bucle.
      await this.sessions.invalidate(active.captchaId);
    }
    if (
      lookup.outcome === RifRegistryOutcome.UNAVAILABLE ||
      lookup.outcome === RifRegistryOutcome.ERROR
    ) {
      await this.cache.setCooldown();
    }

    const snapshot = toSnapshot({ ...lookup, captchaId: active?.captchaId ?? null });
    if (lookup.outcome === RifRegistryOutcome.FOUND) {
      await this.cache.putCached(rif, snapshot);
    }
    await this.audit(snapshot, input.ipHash);
    return this.publishLookupId(snapshot);
  }

  /** Auditoría APPEND-ONLY + evento al Outbox, siempre DENTRO de la transacción. */
  private async audit(snapshot: RifRegistrySnapshot, ipHash: string): Promise<void> {
    const requestId = this.ids.newId();
    const domainEvents: DomainEvent[] =
      snapshot.outcome === RifRegistryOutcome.FOUND && snapshot.legalName !== null
        ? [new CompanyRifVerifiedEvent(snapshot.rif, snapshot.legalName, requestId)]
        : [new CompanyRifLookupDeferredEvent(snapshot.rif, snapshot.outcome, requestId)];

    await this.transactions.runInTransaction(async (tx) => {
      await this.repository.record(tx, {
        id: this.ids.newId(),
        rif: snapshot.rif,
        outcome: snapshot.outcome,
        legalName: snapshot.legalName,
        siglas: snapshot.siglas,
        registro: snapshot.registro,
        actividadEconomica: snapshot.actividadEconomica,
        condicion: snapshot.condicion,
        agenteRetencion: snapshot.agenteRetencion,
        requestId,
        ipHash,
        captchaId: snapshot.captchaId,
      });
      await this.events.publish(domainEvents, null);
    });
  }

  private local(rif: string, outcome: RifRegistryOutcome): RifRegistryResult {
    return {
      rif,
      outcome,
      info: null,
      checkedAt: this.clock.now(),
      fromCache: false,
      captchaId: null,
    };
  }

  private async publishLookupId(
    snapshot: RifRegistrySnapshot,
  ): Promise<LookupCompanyRifResult> {
    const lookupId = this.ids.newId();
    await this.cache.putLookup(lookupId, snapshot);
    return {
      lookupId,
      rif: snapshot.rif,
      outcome: snapshot.outcome,
      legalName: snapshot.legalName,
      registro: snapshot.registro,
      needNewCaptcha: snapshot.outcome === RifRegistryOutcome.CAPTCHA_REQUIRED,
      expiresAt: this.clock.now().getTime() + this.config.lookupTtlSeconds * 1000,
      fromCache: snapshot.fromCache,
    };
  }
}
