import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GenerateBackhaulSlotUseCase } from '../application/use-cases/generate-backhaul-slot.use-case';
import { FindCompatibleBackhaulsUseCase } from '../application/use-cases/find-compatible-backhauls.use-case';
import {
  MATCHING_CONFIG,
  MATCHING_REPOSITORY,
  MatchingConfig,
} from '../application/ports';
import { GenerateBackhaulSlotProcessor } from '../infrastructure/generate-backhaul-slot.processor';
import { MatchBackhaulsProcessor } from '../infrastructure/match-backhauls.processor';
import { MatchingRepository } from '../infrastructure/matching.repository';

@Module({
  providers: [
    GenerateBackhaulSlotUseCase,
    FindCompatibleBackhaulsUseCase,
    GenerateBackhaulSlotProcessor,
    MatchBackhaulsProcessor,
    { provide: MATCHING_REPOSITORY, useClass: MatchingRepository },
    {
      provide: MATCHING_CONFIG,
      useFactory: (config: ConfigService): MatchingConfig => ({
        commissionBps: Number(config.get<number>('platform.commissionBps') ?? 1000),
      }),
      inject: [ConfigService],
    },
  ],
  exports: [
    GenerateBackhaulSlotProcessor,
    MatchBackhaulsProcessor,
    GenerateBackhaulSlotUseCase,
    FindCompatibleBackhaulsUseCase,
    MATCHING_REPOSITORY,
    MATCHING_CONFIG,
  ],
})
export class BackhaulEngineModule {}
