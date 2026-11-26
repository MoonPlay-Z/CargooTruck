import { TripStatus } from '@shared/domain';
import {
  ruleFor,
  STOP_EVENT_CODES,
  STOP_RULES,
  StopEventCategory,
  StopEventCode,
} from '@modules/trips/domain';

describe('Catálogo de reglas de parada (Fase 4)', () => {
  it('tiene regla para los 13 códigos', () => {
    expect(STOP_EVENT_CODES).toHaveLength(13);
    for (const code of STOP_EVENT_CODES) {
      expect(ruleFor(code)).toBeDefined();
    }
    expect(ruleFor('NO_EXISTE')).toBeNull();
  });

  it.each([
    [StopEventCode.REFUELING, 30, TripStatus.PAUSED_ROUTINE],
    [StopEventCode.MEAL_BREAK, 50, TripStatus.PAUSED_ROUTINE],
    [StopEventCode.MANDATORY_REST, 420, TripStatus.PAUSED_ROUTINE],
    [StopEventCode.CHECKPOINT_INSPECTION, 20, TripStatus.PAUSED_ROUTINE],
    [StopEventCode.ACCIDENT_G1_MINOR, 90, TripStatus.PAUSED_INCIDENT],
  ])('%s suma %i min y pasa a %s', (code, delta, state) => {
    const rule = STOP_RULES[code];
    expect(rule.defaultEtaDeltaMin).toBe(delta);
    expect(rule.targetState).toBe(state);
  });

  it('MANDATORY_REST marca al chofer en descanso', () => {
    expect(STOP_RULES[StopEventCode.MANDATORY_REST].marksDriverRest).toBe(true);
  });

  it('ROAD_CLOSURE activa conteo de camiones en 2 km', () => {
    expect(STOP_RULES[StopEventCode.ROAD_CLOSURE].triggersRoadClosure).toBe(true);
    expect(STOP_RULES[StopEventCode.ROAD_CLOSURE].category).toBe(StopEventCategory.INCIDENT);
  });

  it('G1 exige fotos de vehículo Y precintos', () => {
    const g1 = STOP_RULES[StopEventCode.ACCIDENT_G1_MINOR];
    expect(g1.requiresPhotos).toBe(true);
    expect(g1.requiresSealPhotos).toBe(true);
    expect(g1.releasesBackhaul).toBe(false);
  });

  it('G2 libera el retorno y exige trasbordo, sin congelar Escrow', () => {
    const g2 = STOP_RULES[StopEventCode.ACCIDENT_G2_MODERATE];
    expect(g2.targetState).toBe(TripStatus.OUT_OF_SERVICE);
    expect(g2.releasesBackhaul).toBe(true);
    expect(g2.requiresCargoRescue).toBe(true);
    expect(g2.freezesEscrow).toBe(false);
  });

  it('G3 libera el retorno, congela Escrow y emite alerta crítica', () => {
    const g3 = STOP_RULES[StopEventCode.ACCIDENT_G3_CRITICAL];
    expect(g3.targetState).toBe(TripStatus.OUT_OF_SERVICE);
    expect(g3.releasesBackhaul).toBe(true);
    expect(g3.freezesEscrow).toBe(true);
    expect(g3.criticalAlert).toBe(true);
    expect(g3.severity).toBe(4);
  });

  it('los 3 grados de accidente tienen severidad creciente', () => {
    const g1 = STOP_RULES[StopEventCode.ACCIDENT_G1_MINOR].severity;
    const g2 = STOP_RULES[StopEventCode.ACCIDENT_G2_MODERATE].severity;
    const g3 = STOP_RULES[StopEventCode.ACCIDENT_G3_CRITICAL].severity;
    expect(g1).toBeLessThan(g2);
    expect(g2).toBeLessThan(g3);
  });
});
