import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentActor } from '@shared/presentation/decorators/current-actor.decorator';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import { ActorContext } from '@shared/application/actor-context';
import { CompanyRole } from '@shared/domain';
import {
  AddFleetMemberDto,
  ApproveEntityKycDto,
  ListComplianceDocumentsDto,
  LoginDto,
  RegisterComplianceDocumentDto,
  RegisterFreelanceCarrierDto,
  RegisterShipperDto,
  RegisterTransportCompanyDto,
  RegisterVehicleDto,
  ReviewComplianceDocumentDto,
  VerifyCompanyRifDto,
} from '../application/dto';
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
import { AllowedCompanyRoles } from './decorators/allowed-company-roles.decorator';
import { CompanyRoleGuard } from './guards/company-role.guard';
import { VerifiedActorGuard } from './guards/verified-actor.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly loginUseCase: LoginUseCase) {}

  @Post('login')
  public login(@Body() dto: LoginDto): Promise<unknown> {
    return this.loginUseCase.execute(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  public session(@CurrentActor() actor: ActorContext): ActorContext {
    return actor;
  }
}

/**
 * Registro público: NO lleva VerifiedActorGuard (flujo documentos → verificación).
 * Los endpoints de documentos SÍ exigen JWT (método, no clase, para no cerrar el registro).
 */
@Controller('iam-kyc')
export class IamKycController {
  constructor(
    private readonly registerFreelance: RegisterFreelanceCarrierUseCase,
    private readonly registerCompany: RegisterTransportCompanyUseCase,
    private readonly registerShipper: RegisterShipperUseCase,
    private readonly verifyCompanyRif: VerifyCompanyRifUseCase,
    private readonly registerDocumentUseCase: RegisterComplianceDocumentUseCase,
    private readonly listDocumentsUseCase: ListComplianceDocumentsUseCase,
  ) {}

  @Post('verify-rif')
  public verifyRif(@Body() dto: VerifyCompanyRifDto): unknown {
    return this.verifyCompanyRif.execute({ dto });
  }

  @Post('freelance')
  public freelance(@Body() dto: RegisterFreelanceCarrierDto): Promise<unknown> {
    return this.registerFreelance.execute({ dto });
  }

  @Post('transport-company')
  public transportCompany(@Body() dto: RegisterTransportCompanyDto): Promise<unknown> {
    return this.registerCompany.execute({ dto });
  }

  @Post('shipper')
  public shipper(@Body() dto: RegisterShipperDto): Promise<unknown> {
    return this.registerShipper.execute({ dto });
  }

  /** Registra el documento y devuelve la URL prefirmada para subir el binario. */
  @Post('documents')
  @UseGuards(JwtAuthGuard)
  public registerDocument(
    @Body() dto: RegisterComplianceDocumentDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.registerDocumentUseCase.execute({ dto, actor });
  }

  /** Estado documental de una entidad propia (RIF, miembro, vehículo o remolque). */
  @Get('documents')
  @UseGuards(JwtAuthGuard)
  public listDocuments(
    @Query() dto: ListComplianceDocumentsDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.listDocumentsUseCase.execute({ dto, actor });
  }
}

@Controller('fleet')
@UseGuards(JwtAuthGuard)
export class FleetController {
  constructor(
    private readonly addMember: AddFleetMemberUseCase,
    private readonly registerVehicle: RegisterVehicleUseCase,
  ) {}

  @Post('members')
  @AllowedCompanyRoles(CompanyRole.COMPANY_OWNER, CompanyRole.FLEET_DISPATCHER)
  @UseGuards(CompanyRoleGuard)
  public members(
    @Body() dto: AddFleetMemberDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.addMember.execute({ dto, actor });
  }

  @Post('vehicles')
  @AllowedCompanyRoles(CompanyRole.COMPANY_OWNER, CompanyRole.FLEET_DISPATCHER)
  @UseGuards(CompanyRoleGuard)
  public vehicles(
    @Body() dto: RegisterVehicleDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.registerVehicle.execute({ dto, actor });
  }

  /** Endpoint operativo de ejemplo: exige los 4 actores VERIFIED. */
  @Get('verification-probe')
  @UseGuards(VerifiedActorGuard)
  public probe(@CurrentActor() actor: ActorContext): Record<string, unknown> {
    return { ok: true, companyRif: actor.companyId };
  }
}

@Controller('admin/kyc')
@UseGuards(JwtAuthGuard)
export class KycAdminController {
  constructor(
    private readonly approveKyc: ApproveEntityKycUseCase,
    private readonly reviewDocument: ReviewComplianceDocumentUseCase,
    private readonly listPending: ListPendingComplianceDocumentsUseCase,
  ) {}

  @Post('approve')
  public approve(
    @Body() dto: ApproveEntityKycDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.approveKyc.execute({ dto, actor });
  }

  /** Cola de documentos PENDING_REVIEW pendientes de revisión. */
  @Get('documents')
  public pendingDocuments(@CurrentActor() actor: ActorContext): Promise<unknown> {
    return this.listPending.execute({ actor });
  }

  /** Aprueba o rechaza un documento; requiere motivo cuando se rechaza. */
  @Post('documents/review')
  public review(
    @Body() dto: ReviewComplianceDocumentDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.reviewDocument.execute({ dto, actor });
  }
}
