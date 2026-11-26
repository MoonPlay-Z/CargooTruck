import { Cedula, IdentitySource, Rif } from '@shared/domain';
import { CneSuggestion, LegalIdentitySnapshot } from '@shared/application/ports/identity-lookup.interface';

/** Value Object de dominio: identidad ya normalizada, nunca el JSON crudo del proveedor. */
export class LegalIdentity {
  constructor(
    public readonly cedula: Cedula,
    public readonly rif: Rif | null,
    public readonly fullName: string | null,
    public readonly cneSuggestion: CneSuggestion | null,
    public readonly source: IdentitySource,
    public readonly verifiedAt: Date | null,
    public readonly fromCache: boolean,
  ) {}

  public static manual(cedula: Cedula, source: IdentitySource = 'MANUAL'): LegalIdentity {
    return new LegalIdentity(cedula, null, null, null, source, null, false);
  }

  public toSnapshot(): LegalIdentitySnapshot {
    return {
      cedula: this.cedula.value,
      rif: this.rif?.value ?? null,
      fullName: this.fullName,
      cneSuggestion: this.cneSuggestion,
      source: this.source,
      verifiedAt: this.verifiedAt?.toISOString() ?? null,
      fromCache: this.fromCache,
    };
  }

  public static fromSnapshot(s: LegalIdentitySnapshot): LegalIdentity {
    return new LegalIdentity(
      Cedula.create(s.cedula),
      s.rif === null ? null : Rif.create(s.rif),
      s.fullName,
      s.cneSuggestion,
      s.source,
      s.verifiedAt === null ? null : new Date(s.verifiedAt),
      s.fromCache,
    );
  }
}
