/** Contrato mínimo de caso de uso. Un caso de uso = una intención de negocio. */
export interface UseCase<I, O> {
  execute(input: I): Promise<O>;
}
