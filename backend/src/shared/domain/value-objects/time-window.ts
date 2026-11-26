import { DomainError } from '../errors';
import { ValueObject } from '../value-object';

export class InvalidTimeWindowError extends DomainError {
  constructor() {
    super('La ventana temporal debe tener end > start', 'INVALID_TIME_WINDOW', 422);
  }
}

/** Rango semiabierto [start, end). Usado por la regla de solapamiento del trinomio. */
export class TimeWindow implements ValueObject {
  constructor(
    private readonly start: Date,
    private readonly end: Date,
  ) {
    if (end.getTime() <= start.getTime()) {
      throw new InvalidTimeWindowError();
    }
  }

  public get startAt(): Date {
    return new Date(this.start);
  }
  public get endAt(): Date {
    return new Date(this.end);
  }

  public overlaps(other: TimeWindow): boolean {
    return this.start.getTime() < other.end.getTime() && other.start.getTime() < this.end.getTime();
  }

  public contains(instant: Date): boolean {
    const t = instant.getTime();
    return t >= this.start.getTime() && t < this.end.getTime();
  }

  public equals(other: unknown): boolean {
    return (
      other instanceof TimeWindow &&
      other.start.getTime() === this.start.getTime() &&
      other.end.getTime() === this.end.getTime()
    );
  }
}
