import { InvalidStateTransitionDomainError } from './errors';

export type TransitionMap<S extends string, E extends string> = Readonly<
  Record<S, Readonly<Partial<Record<E, S>>>>
>;

/** Máquina de estados genérica y pura. Las reglas concretas viven en cada módulo. */
export class StateMachine<S extends string, E extends string> {
  constructor(
    private readonly transitions: TransitionMap<S, E>,
    private readonly label: string,
  ) {}

  public can(from: S, event: E): boolean {
    return this.transitions[from]?.[event] !== undefined;
  }

  public transition(from: S, event: E): S {
    const to = this.transitions[from]?.[event];
    if (to === undefined) {
      throw new InvalidStateTransitionDomainError(this.label, from, event);
    }
    return to;
  }

  public assert(from: S, to: S): void {
    const reachable = Object.values(this.transitions[from] ?? {});
    if (!reachable.includes(to)) {
      throw new InvalidStateTransitionDomainError(this.label, from, `→${to}`);
    }
  }

  public allowedFrom(from: S): readonly S[] {
    return Object.values(this.transitions[from] ?? {}) as S[];
  }
}
