import { Injectable } from '@nestjs/common';
import { UseCase } from '@shared/application/use-case';
import {
  hasValidRifCheckDigit,
  InvalidRifCheckDigitDomainError,
  Rif,
} from '@shared/domain';
import { VerifyCompanyRifDto } from '../dto';

export interface VerifyCompanyRifInput {
  readonly dto: VerifyCompanyRifDto;
}

export interface VerifyCompanyRifResult {
  readonly rif: string;
  readonly valid: true;
}

@Injectable()
export class VerifyCompanyRifUseCase
  implements UseCase<VerifyCompanyRifInput, VerifyCompanyRifResult>
{
  public async execute(input: VerifyCompanyRifInput): Promise<VerifyCompanyRifResult> {
    const rif = Rif.create(input.dto.rif);
    if (!hasValidRifCheckDigit(rif.value)) throw new InvalidRifCheckDigitDomainError();
    return { rif: rif.value, valid: true };
  }
}
