export type DateValidationResult = { ok: true } | { ok: false; message: string };

const PAST_TOLERANCE_MS = 5 * 60 * 1000; // 5 minutos de tolerancia por reloj local

export function validateDateWindow(
  startValue: string,
  endValue: string,
  options: {
    startLabel?: string;
    endLabel?: string;
    minDurationMinutes?: number;
    now?: Date;
  } = {},
): DateValidationResult {
  const startLabel = options.startLabel ?? "fecha de inicio";
  const endLabel = options.endLabel ?? "fecha límite";
  const minDurationMs = (options.minDurationMinutes ?? 30) * 60 * 1000;
  const nowMs = (options.now ?? new Date()).getTime();

  const startMs = new Date(startValue).getTime();
  const endMs = new Date(endValue).getTime();

  if (Number.isNaN(startMs)) {
    return { ok: false, message: `Ingresa una ${startLabel} válida.` };
  }
  if (Number.isNaN(endMs)) {
    return { ok: false, message: `Ingresa una ${endLabel} válida.` };
  }
  if (startMs < nowMs - PAST_TOLERANCE_MS) {
    return { ok: false, message: `La ${startLabel} no puede estar en el pasado.` };
  }
  if (endMs <= startMs) {
    return { ok: false, message: `La ${endLabel} debe ser posterior a la ${startLabel}.` };
  }
  if (endMs - startMs < minDurationMs) {
    return {
      ok: false,
      message: `Debe haber al menos ${options.minDurationMinutes ?? 30} minutos entre la ${startLabel} y la ${endLabel}.`,
    };
  }
  return { ok: true };
}
