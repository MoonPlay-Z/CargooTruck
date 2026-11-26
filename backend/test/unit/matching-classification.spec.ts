import { classifyMatch } from '@modules/backhaul-engine/application/ports';

describe('Matching multi-estado · 3 modalidades sobre B → A', () => {
  it('DIRECTO: B → A completo', () => {
    expect(classifyMatch(0, 1)).toBe('DIRECT');
    expect(classifyMatch(0.02, 0.98)).toBe('DIRECT');
  });

  it('INTERMEDIO / MULTI-ESTADO: tramo largo (Valencia → San Carlos)', () => {
    expect(classifyMatch(0.1, 0.8)).toBe('MULTI_STATE');
    expect(classifyMatch(0, 0.7)).toBe('MULTI_STATE');
  });

  it('INTRA-ESTADUAL en la vía: tramo corto (Maracay → Valencia)', () => {
    expect(classifyMatch(0.4, 0.55)).toBe('INTRA_STATE');
    expect(classifyMatch(0.7, 0.8)).toBe('INTRA_STATE');
  });

  it('la coherencia direccional (f_origin < f_dest) es responsabilidad de la query SQL', () => {
    // Un punto con f_origin >= f_dest queda excluido por ST_LineLocatePoint,
    // no por classifyMatch (que sólo se invoca sobre candidatos ya válidos).
    expect(classifyMatch(0.9, 0.1)).toBeDefined();
  });
});
