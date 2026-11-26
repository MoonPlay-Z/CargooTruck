/**
 * Consulta de verificación usada por `VerifiedActorGuard` (PRE-CHEQUEO).
 * La validación autoritativa siempre se repite dentro de la transacción del
 * caso de uso; este puerto existe para fallar rápido en el borde HTTP.
 */
export interface VerificationSnapshot {
  readonly companyVerified: boolean;
  readonly memberVerified: boolean;
  readonly vehicleVerified: boolean;
  readonly trailerVerified: boolean;
}

export interface IVerificationQuery {
  resolve(
    companyRif: string,
    vehiclePlate?: string,
    trailerPlate?: string,
    memberId?: string,
  ): Promise<VerificationSnapshot>;
}
