import { TxContext } from '@shared/application/ports/transaction-manager.interface';

/**
 * ORDEN DE BLOQUEO ÚNICO para TODOS los casos de uso de flota:
 *   trips → vehicles → carrier_company_members
 * Compartir este orden entre Assign/Reassign y Fase 3 evita deadlocks cruzados.
 */
export async function lockTrinomioHead(
  tx: TxContext,
  tripId: string,
  vehiclePlate: string,
): Promise<void> {
  await tx.lock('trips', [tripId], 'id');
  // vehicles tiene PK natural `plate` (no `id`): hay que indicarlo explícitamente.
  await tx.lock('vehicles', [vehiclePlate], 'plate');
}

export async function lockTrinomioDriver(tx: TxContext, driverId: string): Promise<void> {
  await tx.lock('carrier_company_members', [driverId], 'id');
}
