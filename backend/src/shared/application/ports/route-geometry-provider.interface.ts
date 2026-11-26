/**
 * Puerto DESACOPLADO de PostGIS (requisito Fase 2). La implementación real ejecuta
 * `ST_Reverse` / `ST_LineLocatePoint` / `ST_Distance` / `ST_DWithin`; los tests unitarios
 * usan un fake en memoria. Ningún caso de uso importa `pg` ni TypeORM.
 */
export interface IRouteGeometryProvider {
  /** `ST_Reverse(corridor::geometry)::geography` → WKT del corredor B → A. */
  reverseCorridor(corridorWkt: string): Promise<string>;

  /** Fracción 0..1 del punto sobre la polilínea (`ST_LineLocatePoint`). */
  locateFraction(corridorWkt: string, pointWkt: string): Promise<number>;

  /** Distancia esferoide en METROS (`geography`). */
  distanceMeters(aWkt: string, bWkt: string): Promise<number>;

  /** `ST_DWithin(geography, geography, metros)`. */
  withinDistance(aWkt: string, bWkt: string, meters: number): Promise<boolean>;
}

export const ROUTE_GEOMETRY_PROVIDER = Symbol('IRouteGeometryProvider');
