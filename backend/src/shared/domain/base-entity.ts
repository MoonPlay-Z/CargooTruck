/** Entidad base. Con claves naturales, `id` es cédula / RIF / placa / uuid. */
export abstract class BaseEntity {
  protected constructor(
    public readonly id: string,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
    public readonly version: number,
  ) {}

  public equals(other: unknown): boolean {
    if (other === null || other === undefined) return false;
    if (this.constructor !== other.constructor) return false;
    return this.id === (other as BaseEntity).id;
  }
}

export interface EntityTimestamps {
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly version: number;
}

export function newTimestamps(): EntityTimestamps {
  const now = new Date();
  return { createdAt: now, updatedAt: now, version: 0 };
}
