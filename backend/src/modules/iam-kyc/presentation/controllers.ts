import { Body, Controller, Get, Inject, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentActor } from '@shared/presentation/decorators/current-actor.decorator';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import { ActorContext } from '@shared/application/actor-context';
import { CompanyRole } from '@shared/domain';
import { ICarrierCompanyMemberRepository } from '../domain';
import { CARRIER_COMPANY_MEMBER_REPOSITORY } from '../application/tokens';
import {
  AddFleetMemberDto,
  ApproveEntityKycDto,
  ListComplianceDocumentsDto,
  LoginDto,
  OsmExchangeDto,
  OsmLinkDto,
  OsmSessionDto,
  RegisterComplianceDocumentDto,
  RegisterFreelanceCarrierDto,
  RegisterShipperDto,
  RegisterTransportCompanyDto,
  RegisterVehicleDto,
  ReviewComplianceDocumentDto,
  UpdateReturnPreferencesDto,
  VerifyCompanyRifDto,
} from '../application/dto';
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
import { AllowedCompanyRoles } from './decorators/allowed-company-roles.decorator';
import { CompanyRoleGuard } from './guards/company-role.guard';
import { VerifiedActorGuard } from './guards/verified-actor.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly loginUseCase: LoginUseCase,
    private readonly startOsmLogin: StartOsmLoginUseCase,
    private readonly exchangeOsmCode: ExchangeOsmCodeUseCase,
    private readonly createOsmSession: CreateOsmSessionUseCase,
    private readonly linkOsmAccount: LinkOsmAccountUseCase,
    private readonly osmStatus: GetOsmStatusUseCase,
  ) {}

  @Post('login')
  public login(@Body() dto: LoginDto): Promise<unknown> {
    return this.loginUseCase.execute(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  public session(@CurrentActor() actor: ActorContext): ActorContext {
    return actor;
  }

  /** ¿Está configurado OSM? Público: sólo un booleano, sin datos de nadie. */
  @Get('osm/availability')
  public osmAvailability(): Promise<unknown> {
    return this.osmStatus.execute(null);
  }

  /** Devuelve la URL de autorización con un `state` de un solo uso. */
  @Post('osm/start')
  public osmStart(): Promise<unknown> {
    return this.startOsmLogin.execute();
  }

  /** Canjea el `code` de OSM: sesión lista o token de vinculación. */
  @Post('osm/exchange')
  public osmExchange(@Body() dto: OsmExchangeDto): Promise<unknown> {
    return this.exchangeOsmCode.execute({ code: dto.code, state: dto.state });
  }

  /** Abre la sesión con el ticket de un solo uso (puede pedir `companyRif`). */
  @Post('osm/session')
  public osmSession(@Body() dto: OsmSessionDto): Promise<unknown> {
    return this.createOsmSession.execute({
      ticket: dto.ticket,
      ...(dto.companyRif === undefined ? {} : { companyRif: dto.companyRif }),
    });
  }

  /** Vincula el OSM recién autorizado a la cuenta autenticada. */
  @Post('osm/link')
  @UseGuards(JwtAuthGuard)
  public osmLink(@Body() dto: OsmLinkDto, @CurrentActor() actor: ActorContext): Promise<unknown> {
    return this.linkOsmAccount.execute({ linkToken: dto.linkToken, actor });
  }

  /** Estado del vínculo para la tarjeta de perfil. */
  @Get('osm/status')
  @UseGuards(JwtAuthGuard)
  public osmLinkStatus(@CurrentActor() actor: ActorContext): Promise<unknown> {
    return this.osmStatus.execute(actor);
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
    @Inject(CARRIER_COMPANY_MEMBER_REPOSITORY)
    private readonly membersRepo: ICarrierCompanyMemberRepository,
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

  /** Preferencias de expansión de ruta / desvíos para retorno inteligente. */
  @Post('return-preferences')
  public async returnPreferences(
    @Body() dto: UpdateReturnPreferencesDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<Record<string, unknown>> {
    if (actor.companyId === null) {
      return { ok: false };
    }
    await this.membersRepo.updateReturnPreferences?.(
      actor.companyId,
      actor.userId,
      dto.acceptsExtendedDetours,
      dto.maxDetourKm,
    );
    return {
      ok: true,
      acceptsExtendedDetours: dto.acceptsExtendedDetours,
      maxDetourKm: dto.maxDetourKm,
    };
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
