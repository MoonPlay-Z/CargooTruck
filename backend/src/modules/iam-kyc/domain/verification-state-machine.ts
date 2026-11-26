import { StateMachine, TransitionMap, VerificationStatus } from '@shared/domain';

export const VerificationEvent = {
  APPROVE: 'APPROVE',
  REJECT: 'REJECT',
  RESUBMIT: 'RESUBMIT',
} as const;
export type VerificationEvent = (typeof VerificationEvent)[keyof typeof VerificationEvent];

const TRANSITIONS: TransitionMap<VerificationStatus, VerificationEvent> = {
  PENDING_VERIFICATION: {
    [VerificationEvent.APPROVE]: 'VERIFIED',
    [VerificationEvent.REJECT]: 'REJECTED',
  },
  VERIFIED: {},
  REJECTED: {
    [VerificationEvent.RESUBMIT]: 'PENDING_VERIFICATION',
  },
};

export const verificationStateMachine = new StateMachine<VerificationStatus, VerificationEvent>(
  TRANSITIONS,
  'VerificationStateMachine',
);
