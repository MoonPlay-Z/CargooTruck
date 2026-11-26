import { OperationsSnapshot } from '../domain';

/**
 * Puerto de lectura del panel. `companyRif=null` ⇒ visión global (sólo ADMIN).
 * Las lecturas son de SCENARIO de consulta: NUNCA dentro de runInTransaction().
 */
export interface IOperationsReadModel {
  snapshot(companyRif: string | null): Promise<OperationsSnapshot>;
}
export const OPERATIONS_READ_MODEL = Symbol('IOperationsReadModel');
