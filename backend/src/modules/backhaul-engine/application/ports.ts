import { TxContext } from '@shared/application/ports/transaction-manager.interface';

export type MatchMode = 'UNIT_ASSIGNED' | 'FLEET_POOL';
export type MatchKind = 'DIRECT' | 'MULTI_STATE' | 'INTRA_STATE';

export interface MatchCandidateRow {
  readonly tripId: string;
  readonly shipmentRequestId: string;
  readonly carrierCompanyRif: string;
  readonly mode: MatchMode;
  readonly vehiclePlate: string;
  readonly trailerPlate: string | null;
  readonly effectiveBodyType: string;
  readonly detourKm: number;
  readonly fOrigin: number;
  readonly fDest: number;
  readonly netRateUsd: string;
}

export interface MatchingQuery {
  /** null = todas las solicitudes OPEN. */
  readonly shipmentRequestId: string | null;
  /** null = todos los BACKHAUL disponibles. */
  readonly backhaulTripId: string | null;
  readonly commissionBps: number;
}

export interface IMatchingRepository {
  find(tx: TxContext, query: MatchingQuery): Promise<readonly MatchCandidateRow[]>;
}

export const MATCHING_REPOSITORY = Symbol('IMatchingRepository');

export interface MatchingConfig {
  readonly commissionBps: number;
}
export const MATCHING_CONFIG = Symbol('MatchingConfig');

/** Clasifica las 3 modalidades del spec sobre el corredor B → A. */
export function classifyMatch(fOrigin: number, fDest: number): MatchKind {
  const coverage = fDest - fOrigin;
  if (fOrigin <= 0.05 && fDest >= 0.95) return 'DIRECT';
  if (coverage < 0.25) return 'INTRA_STATE';
  return 'MULTI_STATE';
}
