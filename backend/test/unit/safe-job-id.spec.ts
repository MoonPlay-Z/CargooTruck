import { safeJobId } from '@shared/application/ports/ports';

/** Regresión: BullMQ rechaza `jobId` con `:`. */
describe('safeJobId', () => {
  it('nunca produce dos puntos', () => {
    expect(safeJobId('sr', 'a:b:c')).not.toContain(':');
    expect(safeJobId('pool', 'V12345678')).toBe('pool-V12345678');
  });

  it('es determinista para idempotencia de encolado', () => {
    expect(safeJobId('bh', 'abc-123')).toBe(safeJobId('bh', 'abc-123'));
  });

  it('normaliza espacios y caracteres raros', () => {
    expect(safeJobId('x', 'a b/c')).toBe('x-a-b-c');
  });
});
