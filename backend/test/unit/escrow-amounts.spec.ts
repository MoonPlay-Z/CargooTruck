import { InvalidStateTransitionDomainError, Money } from '@shared/domain';
import {
  EscrowAmounts,
  InvalidCommissionError,
  InvalidAdvanceBpsError,
  EscrowEvent,
  escrowStateMachine,
} from '@modules/bookings-escrow/domain';

describe('EscrowAmounts · comisión descontada del payout (centavos)', () => {
  it('10% de comisión y 35% de anticipo sobre el NETO', () => {
    const a = new EscrowAmounts(Money.usd('1000.00'), 1000, 3500);
    expect(a.commission.decimal).toBe('100.00');
    expect(a.netPayout.decimal).toBe('900.00');
    expect(a.advance.decimal).toBe('315.00');
    expect(a.finalPayout.decimal).toBe('585.00');
    expect(a.advance.add(a.finalPayout).decimal).toBe(a.netPayout.decimal);
  });

  it('respeta el rango 8%–12%', () => {
    expect(new EscrowAmounts(Money.usd('1000.00'), 800, 3500).commission.decimal).toBe('80.00');
    expect(new EscrowAmounts(Money.usd('1000.00'), 1200, 3500).commission.decimal).toBe('120.00');
  });

  it('sin deriva de float en importes con céntimos', () => {
    const a = new EscrowAmounts(Money.usd('123.45'), 1000, 3500);
    expect(a.commission.decimal).toBe('12.35');
    expect(a.netPayout.decimal).toBe('111.10');
    expect(a.gross.decimal).toBe('123.45');
  });

  it('rechaza comisión fuera de rango y advance_bps inválido', () => {
    expect(() => new EscrowAmounts(Money.usd('100.00'), 700, 3500)).toThrow(
      InvalidCommissionError,
    );
    expect(() => new EscrowAmounts(Money.usd('100.00'), 1300, 3500)).toThrow(
      InvalidCommissionError,
    );
    expect(() => new EscrowAmounts(Money.usd('100.00'), 1000, -1)).toThrow(
      InvalidAdvanceBpsError,
    );
  });
});

describe('EscrowStateMachine', () => {
  it('HELD → ADVANCE_RELEASED → RELEASED', () => {
    const a = escrowStateMachine.transition('HELD', EscrowEvent.RELEASE_ADVANCE);
    expect(a).toBe('ADVANCE_RELEASED');
    expect(escrowStateMachine.transition(a, EscrowEvent.COMPLETE)).toBe('RELEASED');
  });

  it('HELD → RELEASED directo (entrega sin anticipo)', () => {
    expect(escrowStateMachine.transition('HELD', EscrowEvent.COMPLETE)).toBe('RELEASED');
  });

  it('congelación por disputa / seguridad y deshielo (Fases 4/5)', () => {
    const d = escrowStateMachine.transition('HELD', EscrowEvent.FREEZE_DISPUTE);
    expect(d).toBe('DISPUTED_FROZEN');
    expect(escrowStateMachine.transition(d, EscrowEvent.UNFREEZE)).toBe('HELD');
    expect(escrowStateMachine.transition('HELD', EscrowEvent.FREEZE_SECURITY)).toBe(
      'SECURITY_FROZEN',
    );
  });

  it('RELEASED es terminal', () => {
    expect(() => escrowStateMachine.transition('RELEASED', EscrowEvent.COMPLETE)).toThrow(
      InvalidStateTransitionDomainError,
    );
  });

  it('no se puede liberar anticipo dos veces', () => {
    expect(() =>
      escrowStateMachine.transition('ADVANCE_RELEASED', EscrowEvent.RELEASE_ADVANCE),
    ).toThrow(InvalidStateTransitionDomainError);
  });
});
