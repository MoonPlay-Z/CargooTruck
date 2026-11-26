import { DomainError } from '../errors';
import { ValueObject } from '../value-object';

export class InvalidGeoPointError extends DomainError {
  constructor() {
    super('Coordenada fuera de rango (lat -90..90, lng -180..180)', 'INVALID_GEO_POINT', 400);
  }
}

/** Punto geográfico SRID 4326. `toWkt()` produce texto apto para `geography(Point,4326)`. */
export class GeoPoint implements ValueObject {
  constructor(
    private readonly lat: number,
    private readonly lng: number,
  ) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      throw new InvalidGeoPointError();
    }
  }

  public get latitude(): number {
    return this.lat;
  }

  public get longitude(): number {
    return this.lng;
  }

  public toWkt(): string {
    return `SRID=4326;POINT(${this.lng} ${this.lat})`;
  }

  /** Parsea `POINT(lng lat)` o `SRID=4326;POINT(lng lat)`. */
  public static fromWkt(wkt: string): GeoPoint {
    const match = /POINT\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/i.exec(wkt);
    if (!match) {
      throw new InvalidGeoPointError();
    }
    return new GeoPoint(Number(match[2]), Number(match[1]));
  }

  public equals(other: unknown): boolean {
    return other instanceof GeoPoint && other.lat === this.lat && other.lng === this.lng;
  }
}
