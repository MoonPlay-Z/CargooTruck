import { Injectable } from '@nestjs/common';
import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import { TimeWindow } from '@shared/domain';
import { FleetFactsQuery, IFleetFactsProvider } from '../application/ports';
import {
  ActiveAssignmentWindow,
  DriverFact,
  TrailerFact,
  TrinomioFacts,
  VehicleFact,
} from '../domain';

type Row = Record<string, unknown>;

function str(value: unknown): string {
  return String(value);
}
function nullableStr(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}
function date(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}

/** Lee los hechos del trinomio DENTRO de la transacción (mismo QueryRunner). */
@Injectable()
export class FleetFactsProvider implements IFleetFactsProvider {
  public async loadVehicle(tx: TxContext, plate: string): Promise<VehicleFact | null> {
    const rows = await tx.query(
      `SELECT plate, company_id, verification_status, operational_status,
              required_license_grade, default_driver_id
         FROM vehicles WHERE plate = $1`,
      [plate],
    );
    const row = rows[0];
    if (row === undefined) return null;
    return {
      plate: str(row.plate),
      companyRif: str(row.company_id),
      verificationStatus: str(row.verification_status) as VehicleFact['verificationStatus'],
      operationalStatus: str(row.operational_status) as VehicleFact['operationalStatus'],
      requiredLicenseGrade: str(row.required_license_grade) as VehicleFact['requiredLicenseGrade'],
      defaultDriverId: nullableStr(row.default_driver_id),
    };
  }

  public async loadFacts(tx: TxContext, query: FleetFactsQuery): Promise<TrinomioFacts> {
    const companyRows = await tx.query(
      `SELECT rif, verification_status FROM carrier_companies WHERE rif = $1`,
      [query.companyRif],
    );
    const vehicle = await this.loadVehicle(tx, query.vehiclePlate);

    let trailer: TrailerFact | null = null;
    if (query.trailerPlate !== null) {
      const rows = await tx.query(
        `SELECT plate, company_id, verification_status, operational_status
           FROM trailers WHERE plate = $1`,
        [query.trailerPlate],
      );
      const row = rows[0];
      if (row !== undefined) {
        trailer = {
          plate: str(row.plate),
          companyRif: str(row.company_id),
          verificationStatus: str(row.verification_status) as TrailerFact['verificationStatus'],
          operationalStatus: str(row.operational_status) as TrailerFact['operationalStatus'],
        };
      }
    }

    let driver: DriverFact | null = null;
    const driverRows = await tx.query(
      `SELECT id, company_id, license_grade, driver_status, verification_status
         FROM carrier_company_members WHERE id = $1`,
      [query.driverId],
    );
    const driverRow = driverRows[0];
    if (driverRow !== undefined) {
      driver = {
        id: str(driverRow.id),
        companyRif: str(driverRow.company_id),
        licenseGrade: nullableStr(driverRow.license_grade) as DriverFact['licenseGrade'],
        driverStatus: str(driverRow.driver_status) as DriverFact['driverStatus'],
        verificationStatus: str(driverRow.verification_status) as DriverFact['verificationStatus'],
      };
    }

    // Regla 3: solapamiento [start_at, adjusted_eta] con otros viajes activos
    // que usen la MISMA unidad o el MISMO chofer.
    const windowRows = await tx.query(
      `SELECT a.trip_id, t.start_at, t.adjusted_eta
         FROM trip_assignments a
         JOIN trips t ON t.id = a.trip_id
        WHERE a.is_active = TRUE
          AND a.trip_id <> $1
          AND (a.vehicle_id = $2 OR a.driver_id = $3)`,
      [query.excludeTripId, query.vehiclePlate, query.driverId],
    );
    const activeWindows: ActiveAssignmentWindow[] = windowRows.map((row: Row) => ({
      tripId: str(row.trip_id),
      window: new TimeWindow(date(row.start_at), date(row.adjusted_eta)),
    }));

    return {
      companyRif: companyRows[0] === undefined ? '' : str(companyRows[0].rif),
      companyVerified:
        companyRows[0] !== undefined && companyRows[0].verification_status === 'VERIFIED',
      vehicle,
      trailer,
      driver,
      activeWindows,
    };
  }
}
