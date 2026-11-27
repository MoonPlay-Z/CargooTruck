import { Module } from '@nestjs/common';
import { SharedModule } from '@shared/shared.module';
import {
  AddFleetMemberUseCase,
  ApproveEntityKycUseCase,
  CreateOsmSessionUseCase,
  ExchangeOsmCodeUseCase,
  GetOsmStatusUseCase,
  LinkOsmAccountUseCase,
  ListComplianceDocumentsUseCase,
  ListPendingComplianceDocumentsUseCase,
  LoginUseCase,
  RegisterComplianceDocumentUseCase,
  RegisterFreelanceCarrierUseCase,
  RegisterShipperUseCase,
  RegisterTransportCompanyUseCase,
  RegisterVehicleUseCase,
  ReviewComplianceDocumentUseCase,
  StartOsmLoginUseCase,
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
    StartOsmLoginUseCase,
    ExchangeOsmCodeUseCase,
    CreateOsmSessionUseCase,
    LinkOsmAccountUseCase,
    GetOsmStatusUseCase,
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
    StartOsmLoginUseCase,
    ExchangeOsmCodeUseCase,
    CreateOsmSessionUseCase,
    LinkOsmAccountUseCase,
    GetOsmStatusUseCase,
  ],
})
export class IamKycModule {}
