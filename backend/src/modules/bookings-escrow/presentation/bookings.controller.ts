import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { CurrentActor } from '@shared/presentation/decorators/current-actor.decorator';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import { ActorContext } from '@shared/application/actor-context';
import { CompanyRole } from '@shared/domain';
import { AllowedCompanyRoles } from '@modules/iam-kyc/presentation/decorators/allowed-company-roles.decorator';
import { CompanyRoleGuard } from '@modules/iam-kyc/presentation/guards/company-role.guard';
import {
  CompleteDeliveryWithPodDto,
  ConfirmBackhaulBookingDto,
  PublishShipmentRequestDto,
  ReleaseOperationalAdvanceDto,
  WithdrawBalanceDto,
} from '../application/dto';
import { PublishShipmentRequestUseCase } from '../application/use-cases/publish-shipment-request.use-case';
import { ConfirmBackhaulBookingUseCase } from '../application/use-cases/confirm-backhaul-booking.use-case';
import { ReleaseOperationalAdvanceUseCase } from '../application/use-cases/release-operational-advance.use-case';
import { CompleteDeliveryWithPodUseCase } from '../application/use-cases/complete-delivery-with-pod.use-case';
import { WithdrawCarrierBalanceUseCase } from '../application/use-cases/withdraw-carrier-balance.use-case';
import { ListShipmentRequestsUseCase } from '../application/use-cases/list-shipment-requests.use-case';

@Controller('shipments')
@UseGuards(JwtAuthGuard)
export class ShipmentsController {
  constructor(
    private readonly publish: PublishShipmentRequestUseCase,
    private readonly list: ListShipmentRequestsUseCase,
  ) {}

  @Get()
  public listRequests(@CurrentActor() actor: ActorContext): Promise<unknown> {
    return this.list.execute({ actor });
  }

  @Post()
  public publishRequest(
    @Body() dto: PublishShipmentRequestDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.publish.execute({ dto, actor });
  }
}

@Controller('bookings')
@UseGuards(JwtAuthGuard)
export class BookingsController {
  constructor(
    private readonly confirm: ConfirmBackhaulBookingUseCase,
    private readonly advance: ReleaseOperationalAdvanceUseCase,
    private readonly complete: CompleteDeliveryWithPodUseCase,
    private readonly withdraw: WithdrawCarrierBalanceUseCase,
  ) {}

  @Post('confirm')
  public confirmBooking(
    @Body() dto: ConfirmBackhaulBookingDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.confirm.execute({ dto, actor });
  }

  @Post('advance')
  public releaseAdvance(
    @Body() dto: ReleaseOperationalAdvanceDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.advance.execute({ dto, actor });
  }

  @Post('complete')
  public completeDelivery(
    @Body() dto: CompleteDeliveryWithPodDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.complete.execute({ dto, actor });
  }

  /** Retiros financieros: SÓLO COMPANY_OWNER (CompanyRoleGuard). */
  @Post('withdraw')
  @AllowedCompanyRoles(CompanyRole.COMPANY_OWNER)
  @UseGuards(CompanyRoleGuard)
  public withdrawBalance(
    @Body() dto: WithdrawBalanceDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.withdraw.execute({ dto, actor });
  }
}
