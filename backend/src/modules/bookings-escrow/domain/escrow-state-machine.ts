import { EscrowStatus, StateMachine, TransitionMap } from '@shared/domain';

export const EscrowEvent = {
  RELEASE_ADVANCE: 'RELEASE_ADVANCE',
  COMPLETE: 'COMPLETE',
  FREEZE_DISPUTE: 'FREEZE_DISPUTE',
  FREEZE_SECURITY: 'FREEZE_SECURITY',
  UNFREEZE: 'UNFREEZE',
  REFUND: 'REFUND',
} as const;
export type EscrowEvent = (typeof EscrowEvent)[keyof typeof EscrowEvent];

const S = EscrowStatus;

/** Fases 4/5 usarán FREEZE_* para accidentes G3 y atracos. */
export const ESCROW_TRANSITIONS: TransitionMap<EscrowStatus, EscrowEvent> = {
  [S.HELD]: {
    [EscrowEvent.RELEASE_ADVANCE]: S.ADVANCE_RELEASED,
    [EscrowEvent.COMPLETE]: S.RELEASED,
    [EscrowEvent.FREEZE_DISPUTE]: S.DISPUTED_FROZEN,
    [EscrowEvent.FREEZE_SECURITY]: S.SECURITY_FROZEN,
    [EscrowEvent.REFUND]: S.REFUNDED,
  },
  [S.ADVANCE_RELEASED]: {
    [EscrowEvent.COMPLETE]: S.RELEASED,
    [EscrowEvent.FREEZE_DISPUTE]: S.DISPUTED_FROZEN,
    [EscrowEvent.FREEZE_SECURITY]: S.SECURITY_FROZEN,
  },
  [S.DISPUTED_FROZEN]: {
    [EscrowEvent.UNFREEZE]: S.HELD,
    [EscrowEvent.REFUND]: S.REFUNDED,
  },
  [S.SECURITY_FROZEN]: {
    [EscrowEvent.UNFREEZE]: S.HELD,
    [EscrowEvent.REFUND]: S.REFUNDED,
  },
  [S.RELEASED]: {},
  [S.REFUNDED]: {},
};

export const escrowStateMachine = new StateMachine<EscrowStatus, EscrowEvent>(
  ESCROW_TRANSITIONS,
  'EscrowStateMachine',
);
