import { Module } from '@nestjs/common';
import { SharedModule } from '@shared/shared.module';
import {
  AddFleetMemberUseCase,
  ApproveEntityKycUseCase,
  ListComplianceDocumentsUseCase,
  ListPendingComplianceDocumentsUseCase,
  LoginUseCase,
  RegisterComplianceDocumentUseCase,
  RegisterFreelanceCarrierUseCase,
  RegisterShipperUseCase,
  RegisterTransportCompanyUseCase,
  RegisterVehicleUseCase,
  ReviewComplianceDocumentUseCase,
  VerifyCompanyRifUseCase,
} from '../application';
import { IamKycInfrastructureModule } from '../infrastructure/iam-kyc.infrastructure.module';
import { AuthController, FleetController, IamKycController, KycAdminController } from './controllers';
import { CompanyRoleGuard } from './guards/company-role.guard';
import { VerifiedActorGuard } from './guards/verified-actor.guard';

@Module({
  imports: [SharedModule, IamKycInfrastructureModule],
  controllers: [AuthController, IamKycController, FleetController, KycAdminController],
  providers: [
    RegisterFreelanceCarrierUseCase,
    RegisterShipperUseCase,
    RegisterTransportCompanyUseCase,
    AddFleetMemberUseCase,
    RegisterVehicleUseCase,
    VerifyCompanyRifUseCase,
    ApproveEntityKycUseCase,
    LoginUseCase,
    RegisterComplianceDocumentUseCase,
    ReviewComplianceDocumentUseCase,
    ListComplianceDocumentsUseCase,
    ListPendingComplianceDocumentsUseCase,
    CompanyRoleGuard,
    VerifiedActorGuard,
  ],
  exports: [
    RegisterFreelanceCarrierUseCase,
    RegisterShipperUseCase,
    RegisterTransportCompanyUseCase,
    AddFleetMemberUseCase,
    RegisterVehicleUseCase,
    ApproveEntityKycUseCase,
    LoginUseCase,
  ],
})
export class IamKycModule {}
