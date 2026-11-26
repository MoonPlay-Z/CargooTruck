import { DomainError } from '../errors';
import { GeoPoint } from './geo-point';

export class InvalidCorridorError extends DomainError {
  constructor() {
    super('Un corredor requiere al menos 2 vértices', 'INVALID_CORRIDOR', 422);
  }
}

/** Construye EWKT `SRID=4326;LINESTRING(lng lat, ...)`. LÓGICA PURA (domain/). */
export function buildCorridorWkt(points: readonly GeoPoint[]): string {
  if (points.length < 2) throw new InvalidCorridorError();
  const coords = points.map((p) => `${p.longitude} ${p.latitude}`).join(',');
  return `SRID=4326;LINESTRING(${coords})`;
}
