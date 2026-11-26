import { Module } from '@nestjs/common';
import { FLEET_ELIGIBILITY_POLICY } from '@modules/iam-kyc/domain';
import { FLEET_FACTS_PROVIDER } from '../application/ports';
import { FleetEligibilityPolicy } from './fleet-eligibility.policy';
import { FleetFactsProvider } from './fleet-facts.provider';

@Module({
  providers: [
    { provide: FLEET_FACTS_PROVIDER, useClass: FleetFactsProvider },
    FleetEligibilityPolicy,
    { provide: FLEET_ELIGIBILITY_POLICY, useExisting: FleetEligibilityPolicy },
  ],
  exports: [FLEET_FACTS_PROVIDER, FleetEligibilityPolicy, FLEET_ELIGIBILITY_POLICY],
})
export class FleetDispatchInfrastructureModule {}
