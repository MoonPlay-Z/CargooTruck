import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { buildCorridorWkt, GeoPoint } from '@shared/domain';
import { IRouteGeometryProvider } from '@shared/application/ports/route-geometry-provider.interface';
import { DATA_SOURCE } from './data-source';

/** Fragmentos SQL PostGIS parametrizados. Nunca interpolar valores del usuario. */
export class PostGisHelper {
  /** `SRID=4326;POINT(lng lat)` apto para `geography(Point,4326)`. */
  public static pointWkt(point: GeoPoint): string {
    return point.toWkt();
  }

  /** Delega en la lógica pura de `domain/` (regla de capas). */
  public static lineWkt(points: readonly GeoPoint[]): string {
    return buildCorridorWkt(points);
  }

  /** Expresión de capacidad efectiva (decisión: CHUTO + remolque sí matchea). */
  public static readonly EFFECTIVE_BODY_TYPE_SQL = 'COALESCE(tr.body_type, v.body_type)';
  public static readonly EFFECTIVE_MAX_WEIGHT_SQL =
    'LEAST(v.max_weight_kg, COALESCE(tr.max_weight_kg, v.max_weight_kg))';

  /** `ST_Reverse(...::geometry)::geography` para generar el BACKHAUL B → A. */
  public static readonly REVERSE_CORRIDOR_SQL =
    'ST_Reverse(route_corridor::geometry)::geography';

  /** Coherencia direccional estricta (sin retrocesos). */
  public static readonly DIRECTIONAL_COHERENCE_SQL =
    'ST_LineLocatePoint(t.route_corridor::geometry, sr.origin_point::geometry) < ' +
    'ST_LineLocatePoint(t.route_corridor::geometry, sr.destination_point::geometry)';

  /** Desvío total en km para el ranking. */
  public static readonly DETOUR_KM_SQL =
    '(ST_Distance(t.route_corridor, sr.origin_point) + ' +
    'ST_Distance(t.route_corridor, sr.destination_point)) / 1000.0';
}

/** Implementación real del puerto desacoplado `IRouteGeometryProvider`. */
@Injectable()
export class PostGisRouteGeometryProvider implements IRouteGeometryProvider {
  constructor(@Inject(DATA_SOURCE) private readonly dataSource: DataSource) {}

  private async scalar<T>(sql: string, parameters: readonly unknown[]): Promise<T> {
    const rows = (await this.dataSource.query(sql, parameters as unknown[])) as Record<string, unknown>[];
    const first = rows[0];
    if (first === undefined) {
      throw new Error('PostGIS no devolvió filas');
    }
    return Object.values(first)[0] as T;
  }

  public async reverseCorridor(corridorWkt: string): Promise<string> {
    return this.scalar<string>('SELECT ST_AsText(ST_Reverse($1::geometry)) AS wkt', [corridorWkt]);
  }

  public async locateFraction(corridorWkt: string, pointWkt: string): Promise<number> {
    const value = await this.scalar<string>(
      'SELECT ST_LineLocatePoint($1::geometry, $2::geometry)::text AS f',
      [corridorWkt, pointWkt],
    );
    return Number(value);
  }

  public async distanceMeters(aWkt: string, bWkt: string): Promise<number> {
    const value = await this.scalar<string>(
      'SELECT ST_Distance($1::geography, $2::geography)::text AS d',
      [aWkt, bWkt],
    );
    return Number(value);
  }

  public async withinDistance(aWkt: string, bWkt: string, meters: number): Promise<boolean> {
    const value = await this.scalar<boolean | string>(
      'SELECT ST_DWithin($1::geography, $2::geography, $3) AS ok',
      [aWkt, bWkt, meters],
    );
    return value === true || value === 't' || value === 'true';
  }
}
