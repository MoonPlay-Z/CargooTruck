import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import { TrinomioFacts, VehicleFact } from '../domain';

export interface FleetFactsQuery {
  readonly companyRif: string;
  readonly vehiclePlate: string;
  readonly trailerPlate: string | null;
  readonly driverId: string;
  /** Se excluye el viaje que se está (re)asignando para no chocar consigo mismo. */
  readonly excludeTripId: string;
  readonly startAt: Date;
  readonly adjustedEta: Date;
}

export interface IFleetFactsProvider {
  loadVehicle(tx: TxContext, plate: string): Promise<VehicleFact | null>;
  loadFacts(tx: TxContext, query: FleetFactsQuery): Promise<TrinomioFacts>;
}

export const FLEET_FACTS_PROVIDER = Symbol('IFleetFactsProvider');
