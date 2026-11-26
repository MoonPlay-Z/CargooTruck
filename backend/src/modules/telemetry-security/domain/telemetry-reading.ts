import { GeoPoint } from '@shared/domain';

/** Lectura GPS ya validada (nunca el payload crudo del socket/MQTT). */
export interface TelemetryReading {
  readonly vehiclePlate: string;
  readonly tripId: string;
  readonly driverId: string;
  readonly point: GeoPoint;
  readonly speedKmh: number;
  readonly heading: number | null;
  readonly batteryPct: number | null;
  readonly deviceTimestamp: Date;
  /** 30 s por defecto; 3 s en Nivel 1; oculta en modo silencioso. */
  readonly samplingIntervalS: number;
  readonly isHidden: boolean;
}
