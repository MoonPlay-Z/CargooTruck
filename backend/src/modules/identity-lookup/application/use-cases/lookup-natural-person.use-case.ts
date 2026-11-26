import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, IClock, ID_GENERATOR, IIdGenerator } from '@shared/application/ports/ports';
import {
  LegalIdentitySnapshot,
  LookupRequest,
  LookupResult,
} from '@shared/application/ports/identity-lookup.interface';
import { Cedula, IdentitySource } from '@shared/domain';
import {
  buildFullName,
  IdentityLookupConfigError,
  IdentityLookupUnavailableError,
  IdentityRateLimitedError,
  InvalidLookupNonceError,
  LegalIdentity,
  LookupOutcome,
  normalizeProviderRif,
} from '../../domain';
import {
  ICaptchaPort,
  IdentityLookupConfig,
  ILookupAudit,
  ILookupCache,
  INaturalPersonProvider,
  ProviderCne,
  ProviderResult,
} from '../ports';
import {
  CAPTCHA_PORT,
  IDENTITY_LOOKUP_CONFIG,
  LOOKUP_AUDIT,
  LOOKUP_CACHE,
  NATURAL_PERSON_PROVIDER,
} from '../tokens';

/**
 * Orquesta la consulta de identidad. NO abre transacción SQL y NUNCA debe ser
 * invocado dentro de `runInTransaction()` (regla en `.cursorrules`).
 *
 * Orden: nonce → captcha → rate limit → caché → cooldown → cuota local → HTTP.
 */
@Injectable()
export class LookupNaturalPersonUseCase {
  private readonly logger = new Logger(LookupNaturalPersonUseCase.name);

  constructor(
    @Inject(IDENTITY_LOOKUP_CONFIG) private readonly config: IdentityLookupConfig,
    @Inject(NATURAL_PERSON_PROVIDER) private readonly provider: INaturalPersonProvider,
    @Inject(LOOKUP_CACHE) private readonly cache: ILookupCache,
    @Inject(LOOKUP_AUDIT) private readonly audit: ILookupAudit,
    @Inject(CAPTCHA_PORT) private readonly captcha: ICaptchaPort,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(CLOCK) private readonly clock: IClock,
  ) {}

  public async execute(input: LookupRequest): Promise<LookupResult> {
    if (this.config.mode === 'off' || !this.config.configured) {
      throw new IdentityLookupUnavailableError('CEDULA_API_MODE=off o credenciales ausentes');
    }

    if (!(await this.cache.consumeNonce(input.nonce, input.ipHash))) {
      throw new InvalidLookupNonceError();
    }
    if (!(await this.captcha.verify(input.captchaToken, input.ipHash))) {
      throw new InvalidLookupNonceError();
    }

    const cedula = Cedula.create(input.cedula);
    const documentKey = cedula.value;
    const hourKey = this.hourKey();

    if (
      !(await this.cache.checkRateLimit(
        input.ipHash,
        documentKey,
        this.config.ratePerIp,
        this.config.ratePerDocument,
      ))
    ) {
      throw new IdentityRateLimitedError();
    }

    const cached = await this.cache.getCached(documentKey);
    if (cached !== null) {
      return this.publish(
        LegalIdentity.fromSnapshot({ ...cached, fromCache: true, source: cached.source }),
      );
    }

    if (await this.cache.isCoolingDown(hourKey)) {
      return this.terminal(cedula, documentKey, input, 'UNAVAILABLE', LookupOutcome.DEFERRED);
    }
    if (!(await this.cache.reserveQuota(hourKey, this.config.localQuotaPerHour))) {
      await this.cache.setCooldown(hourKey, this.secondsToNextHour());
      return this.terminal(cedula, documentKey, input, 'UNAVAILABLE', LookupOutcome.DEFERRED);
    }

    const result = await this.provider.fetchByCedula(cedula);
    return this.handleProviderResult(result, cedula, documentKey, input, hourKey);
  }

  private async handleProviderResult(
    result: ProviderResult,
    cedula: Cedula,
    documentKey: string,
    input: LookupRequest,
    hourKey: string,
  ): Promise<LookupResult> {
    if (result.kind === 'FOUND') {
      const person = result.person;
      const rif = normalizeProviderRif(person.rif, person.nacionalidad, cedula);
      const fullName = buildFullName({
        primerNombre: person.primerNombre,
        segundoNombre: person.segundoNombre,
        primerApellido: person.primerApellido,
        segundoApellido: person.segundoApellido,
      });
      const source: IdentitySource = rif !== null ? 'EXTERNALLY_VERIFIED' : 'PENDING';
      const identity = new LegalIdentity(
        cedula,
        rif,
        fullName,
        this.toCne(person.cne),
        source,
        this.clock.now(),
        false,
      );
      await this.audit.record({
        documentKey,
        outcome: rif !== null ? LookupOutcome.FOUND : LookupOutcome.MALFORMED,
        providerHasRif: person.rif !== null,
        providerHasNames: fullName !== null,
        requestId: input.requestId,
        ipHash: input.ipHash,
      });
      await this.cache.putCached(documentKey, identity.toSnapshot(), this.config.cacheTtlSeconds);
      return this.publish(identity);
    }

    if (result.kind === 'NOT_FOUND') {
      // Puede ser OPT-OUT (aviso legal). Nunca se reintenta ni se bloquea.
      if (this.config.mode === 'required') {
        throw new IdentityLookupUnavailableError('RECORD_NOT_FOUND / opt-out');
      }
      await this.audit.record({
        documentKey,
        outcome: LookupOutcome.NOT_FOUND,
        providerHasRif: false,
        providerHasNames: false,
        requestId: input.requestId,
        ipHash: input.ipHash,
      });
      const identity = LegalIdentity.manual(cedula, 'MANUAL');
      await this.cache.putCached(documentKey, identity.toSnapshot(), this.config.cacheTtlSeconds);
      return this.publish(identity);
    }

    if (result.code === 'MAX_NUM_REQUEST') {
      await this.cache.setCooldown(hourKey, this.secondsToNextHour());
      if (this.config.mode === 'required') {
        throw new IdentityLookupUnavailableError('MAX_NUM_REQUEST');
      }
      return this.terminal(cedula, documentKey, input, 'UNAVAILABLE', LookupOutcome.RATE_LIMITED);
    }

    if (result.code === 'INVALID_TOKEN' || result.code === 'URL_ERROR') {
      await this.audit.record({
        documentKey,
        outcome: LookupOutcome.ERROR,
        providerHasRif: false,
        providerHasNames: false,
        requestId: input.requestId,
        ipHash: input.ipHash,
      });
      throw new IdentityLookupConfigError();
    }

    // Transitorio: DB_ERROR / NETWORK / MALFORMED → PENDING + evento Outbox en el registro.
    this.logger.warn(`Proveedor de identidad transitoriamente no disponible: ${result.code}`);
    if (this.config.mode === 'required') {
      throw new IdentityLookupUnavailableError(result.code);
    }
    return this.terminal(cedula, documentKey, input, 'PENDING', LookupOutcome.DEFERRED);
  }

  private async terminal(
    cedula: Cedula,
    documentKey: string,
    input: LookupRequest,
    source: IdentitySource,
    outcome: LookupOutcome,
  ): Promise<LookupResult> {
    await this.audit.record({
      documentKey,
      outcome,
      providerHasRif: false,
      providerHasNames: false,
      requestId: input.requestId,
      ipHash: input.ipHash,
    });
    // NO se cachea PENDING/UNAVAILABLE: el siguiente intento debe poder reconsultar.
    return this.publish(LegalIdentity.manual(cedula, source));
  }

  private async publish(identity: LegalIdentity): Promise<LookupResult> {
    const lookupId = this.ids.newId();
    const snapshot: LegalIdentitySnapshot = identity.toSnapshot();
    const expiresAt = this.clock.now().getTime() + this.config.lookupTtlSeconds * 1000;
    await this.cache.putLookup(lookupId, snapshot, this.config.lookupTtlSeconds);
    return { lookupId, identity: snapshot, expiresAt };
  }

  private toCne(cne: ProviderCne | null): LegalIdentitySnapshot['cneSuggestion'] {
    if (cne === null) return null;
    return {
      estado: cne.estado,
      municipio: cne.municipio,
      parroquia: cne.parroquia,
      centroElectoral: cne.centroElectoral,
    };
  }

  /** Clave alineada a la hora de calendario (el proveedor usa HOUR(NOW())). */
  private hourKey(): string {
    return this.clock.now().toISOString().slice(0, 13).replace(/[-T]/g, '');
  }

  private secondsToNextHour(): number {
    const now = this.clock.now();
    const next = new Date(now.getTime());
    next.setUTCMinutes(0, 0, 0);
    next.setUTCHours(next.getUTCHours() + 1);
    return Math.max(60, Math.ceil((next.getTime() - now.getTime()) / 1000));
  }
}
