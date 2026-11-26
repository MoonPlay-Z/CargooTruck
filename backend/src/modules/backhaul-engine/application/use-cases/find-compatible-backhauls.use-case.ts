import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import { DOMAIN_EVENT_BUS } from '@shared/application/ports/ports';
import { DomainEvent, DomainEventBus } from '@shared/domain';
import {
  IMatchingRepository,
  MATCHING_CONFIG,
  MATCHING_REPOSITORY,
  MatchKind,
  MatchingConfig,
  classifyMatch,
} from '../ports';
import { BackhaulMatchesFoundEvent } from '../../domain';

export interface FindCompatibleBackhaulsInput {
  readonly shipmentRequestId?: string;
  readonly backhaulTripId?: string;
}

export interface MatchResult {
  readonly tripId: string;
  readonly shipmentRequestId: string;
  readonly carrierCompanyRif: string;
  readonly mode: 'UNIT_ASSIGNED' | 'FLEET_POOL';
  readonly kind: MatchKind;
  readonly vehiclePlate: string;
  readonly trailerPlate: string | null;
  readonly effectiveBodyType: string;
  readonly detourKm: number;
  readonly corridorCoveragePct: number;
  readonly netRateUsd: string;
}

/**
 * Motor de matching multi-estado. Se dispara por BullMQ tanto al publicarse
 * una `shipment_request` como al crearse un `BACKHAUL` (parámetros opcionales).
 *
 * Las 3 modalidades del spec salen de `f_origin < f_dest`: DIRECTO (0→1),
 * MULTI-ESTADO e INTRA-ESTADUAL (tramo corto), siempre avanzando hacia A.
 */
@Injectable()
export class FindCompatibleBackhaulsUseCase
  implements UseCase<FindCompatibleBackhaulsInput, readonly MatchResult[]>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(MATCHING_REPOSITORY) private readonly matching: IMatchingRepository,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(MATCHING_CONFIG) private readonly config: MatchingConfig,
  ) {}

  public async execute(
    input: FindCompatibleBackhaulsInput,
  ): Promise<readonly MatchResult[]> {
    const shipmentRequestId = input.shipmentRequestId ?? null;
    const backhaulTripId = input.backhaulTripId ?? null;

    return this.transactions.runInTransaction(async (tx) => {
      const rows = await this.matching.find(tx, {
        shipmentRequestId,
        backhaulTripId,
        commissionBps: this.config.commissionBps,
      });

      const results: MatchResult[] = rows.map((row) => ({
        tripId: row.tripId,
        shipmentRequestId: row.shipmentRequestId,
        carrierCompanyRif: row.carrierCompanyRif,
        mode: row.mode,
        kind: classifyMatch(row.fOrigin, row.fDest),
        vehiclePlate: row.vehiclePlate,
        trailerPlate: row.trailerPlate,
        effectiveBodyType: row.effectiveBodyType,
        detourKm: row.detourKm,
        corridorCoveragePct: (row.fDest - row.fOrigin) * 100,
        netRateUsd: row.netRateUsd,
      }));

      if (results.length > 0) {
        const domainEvents: DomainEvent[] = [
          new BackhaulMatchesFoundEvent(
            backhaulTripId ?? shipmentRequestId ?? 'all',
            results.length,
            shipmentRequestId,
          ),
        ];
        await this.events.publish(domainEvents, null);
      }
      return results;
    });
  }
}
