export interface StopEventRecord {
  readonly id: string;
  readonly tripId: string;
  readonly affectedBackhaulId: string | null;
  readonly vehiclePlate: string;
  readonly driverId: string | null;
  readonly companyRif: string | null;
  readonly category: string;
  readonly code: string;
  readonly severity: number;
  readonly startedAt: Date;
  readonly endedAt: Date | null;
  readonly estimatedDurationMin: number;
  readonly actualDurationMin: number | null;
  readonly etaDeltaMin: number;
  readonly adjustedEtaBefore: Date | null;
  readonly adjustedEtaAfter: Date | null;
  readonly resultState: string;
  readonly marksDriverRest: boolean;
}
