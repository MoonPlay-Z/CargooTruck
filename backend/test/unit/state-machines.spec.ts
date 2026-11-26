import { InvalidStateTransitionDomainError, TripStatus } from '@shared/domain';
import { TripEvent, tripStateMachine } from '@shared/domain/state-machines/trip-state-machine';
import {
  VerificationEvent,
  verificationStateMachine,
} from '@modules/iam-kyc/domain/verification-state-machine';
import { VerificationStatus } from '@shared/domain';

describe('VerificationStateMachine', () => {
  it('PENDING → VERIFIED | REJECTED', () => {
    expect(
      verificationStateMachine.transition(
        VerificationStatus.PENDING_VERIFICATION,
        VerificationEvent.APPROVE,
      ),
    ).toBe('VERIFIED');
    expect(
      verificationStateMachine.transition(
        VerificationStatus.PENDING_VERIFICATION,
        VerificationEvent.REJECT,
      ),
    ).toBe('REJECTED');
  });

  it('REJECTED → PENDING al reenviar documentos', () => {
    expect(
      verificationStateMachine.transition(
        VerificationStatus.REJECTED,
        VerificationEvent.RESUBMIT,
      ),
    ).toBe('PENDING_VERIFICATION');
  });

  it('rechaza aprobar desde VERIFIED y desde REJECTED', () => {
    expect(() =>
      verificationStateMachine.transition(VerificationStatus.VERIFIED, VerificationEvent.APPROVE),
    ).toThrow(InvalidStateTransitionDomainError);
    expect(() =>
      verificationStateMachine.transition(VerificationStatus.REJECTED, VerificationEvent.APPROVE),
    ).toThrow(InvalidStateTransitionDomainError);
  });
});

describe('TripStateMachine (enum canónico único)', () => {
  it('recorre el happy path completo', () => {
    let state: TripStatus = TripStatus.AVAILABLE_IDLE;
    const events: TripEvent[] = [
      TripEvent.CONFIRM,
      TripEvent.ARRIVE_PICKUP,
      TripEvent.DEPART,
      TripEvent.ARRIVE_DELIVERY,
      TripEvent.DELIVER,
    ];
    for (const event of events) {
      state = tripStateMachine.transition(state, event);
    }
    expect(state).toBe(TripStatus.DELIVERED);
  });

  it('pausa rutinaria y reanuda', () => {
    const paused = tripStateMachine.transition(
      TripStatus.IN_TRANSIT,
      TripEvent.PAUSE_ROUTINE,
    );
    expect(paused).toBe(TripStatus.PAUSED_ROUTINE);
    expect(tripStateMachine.transition(paused, TripEvent.RESUME)).toBe(TripStatus.IN_TRANSIT);
  });

  it('incidente grave y amenaza de seguridad', () => {
    expect(
      tripStateMachine.transition(TripStatus.IN_TRANSIT, TripEvent.DISABLE),
    ).toBe(TripStatus.OUT_OF_SERVICE);
    expect(
      tripStateMachine.transition(TripStatus.IN_TRANSIT, TripEvent.SECURITY_THREAT),
    ).toBe(TripStatus.SECURITY_ALERT);
  });

  it('DELIVERED es terminal', () => {
    expect(() =>
      tripStateMachine.transition(TripStatus.DELIVERED, TripEvent.CANCEL),
    ).toThrow(InvalidStateTransitionDomainError);
  });

  it('no permite saltar de AVAILABLE_IDLE a IN_TRANSIT', () => {
    expect(() =>
      tripStateMachine.transition(TripStatus.AVAILABLE_IDLE, TripEvent.DEPART),
    ).toThrow(InvalidStateTransitionDomainError);
  });

  it('Fase 4: pausa desde EN_ROUTE_TO_PICKUP y reanudación', () => {
    const paused = tripStateMachine.transition(
      TripStatus.EN_ROUTE_TO_PICKUP,
      TripEvent.PAUSE_ROUTINE,
    );
    expect(paused).toBe(TripStatus.PAUSED_ROUTINE);
    expect(tripStateMachine.transition(paused, TripEvent.RESUME)).toBe(TripStatus.IN_TRANSIT);
  });

  it('Fase 4: reportar otra parada estando pausado mantiene el estado', () => {
    expect(
      tripStateMachine.transition(TripStatus.PAUSED_ROUTINE, TripEvent.PAUSE_ROUTINE),
    ).toBe(TripStatus.PAUSED_ROUTINE);
    expect(
      tripStateMachine.transition(TripStatus.PAUSED_INCIDENT, TripEvent.PAUSE_INCIDENT),
    ).toBe(TripStatus.PAUSED_INCIDENT);
  });

  it('Fase 4: accidente G2/G3 → OUT_OF_SERVICE; G1 → PAUSED_INCIDENT', () => {
    expect(
      tripStateMachine.transition(TripStatus.IN_TRANSIT, TripEvent.DISABLE),
    ).toBe(TripStatus.OUT_OF_SERVICE);
    expect(
      tripStateMachine.transition(TripStatus.IN_TRANSIT, TripEvent.PAUSE_INCIDENT),
    ).toBe(TripStatus.PAUSED_INCIDENT);
  });

  it('Fase 4: SECURITY_ALERT se limpia con CLEAR_SECURITY', () => {
    expect(
      tripStateMachine.transition(TripStatus.SECURITY_ALERT, TripEvent.CLEAR_SECURITY),
    ).toBe(TripStatus.IN_TRANSIT);
  });
});
