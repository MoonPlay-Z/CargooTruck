import {
  CarrierOfficeView,
  OperationsSnapshot,
  TrackingConfigView,
  TrackingDirectoryView,
} from '../domain';

export interface UpdateTrackingConfigInput {
  readonly trackingEnabled?: boolean;
  readonly shareLiveLocation?: boolean;
  readonly showAffiliation?: boolean;
  readonly showTruckAvailability?: boolean;
  readonly refreshIntervalSec?: number;
}

export interface UpdateCarrierOfficeInput {
  readonly officeAddress?: string | null;
  readonly lat?: number | null;
  readonly lng?: number | null;
}

/**
 * Puerto de lectura del panel. `companyRif=null` ⇒ visión global (sólo ADMIN).
 * Las lecturas son de SCENARIO de consulta: NUNCA dentro de runInTransaction().
 */
export interface IOperationsReadModel {
  snapshot(companyRif: string | null): Promise<OperationsSnapshot>;
  trackingDirectory(userCedula: string): Promise<TrackingDirectoryView>;
  updateTrackingConfig(
    userCedula: string,
    input: UpdateTrackingConfigInput,
  ): Promise<TrackingConfigView>;
  updateCarrierOffice(
    companyRif: string,
    input: UpdateCarrierOfficeInput,
  ): Promise<CarrierOfficeView | null>;
}
export const OPERATIONS_READ_MODEL = Symbol('IOperationsReadModel');
