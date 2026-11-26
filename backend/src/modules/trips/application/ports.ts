export interface TripConfig {
  readonly defaultMaxDetourKm: string;
  readonly backhaulOperationalMarginMin: number;
}
export const TRIP_CONFIG = Symbol('TripConfig');
