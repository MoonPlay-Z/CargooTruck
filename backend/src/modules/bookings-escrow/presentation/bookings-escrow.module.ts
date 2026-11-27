import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { INCIDENT_COORDINATION } from '@shared/application/ports/incident-coordination.interface';
import { CompanyRoleGuard } from '@modules/iam-kyc/presentation/guards/company-role.guard';
import { IamKycInfrastructureModule } from '@modules/iam-kyc/infrastructure/iam-kyc.infrastructure.module';
import { BackhaulEngineModule } from '@modules/backhaul-engine/presentation/backhaul-engine.module';
import {
  ConfirmBackhaulBookingUseCase,
  PublishShipmentRequestUseCase,
  ReleaseOperationalAdvanceUseCase,
  CompleteDeliveryWithPodUseCase,
  WithdrawCarrierBalanceUseCase,
  AdvancePoolBookingUseCase,
  ListShipmentRequestsUseCase,
} from '../application';
import { TariffNegotiationService } from '../application/tariff-negotiation.service';
import {
  ESCROW_CONFIG,
  EscrowConfig,
} from '../application/ports';
import {
  BALANCE_REPOSITORY,
  BOOKING_REPOSITORY,
  DELIVERY_PROOF_REPOSITORY,
  ESCROW_REPOSITORY,
  SHIPMENT_REQUEST_QUERY_REPOSITORY,
  SHIPMENT_REQUEST_REPOSITORY,
} from '../application/tokens';
import {
  BalanceSqlRepository,
  BookingSqlRepository,
  DeliveryProofSqlRepository,
  EscrowSqlRepository,
  ShipmentRequestSqlRepository,
  ShipmentRequestQuerySqlRepository,
} from '../infrastructure/booking-sql.repository';
import { PoolBookingProcessor } from '../infrastructure/pool-booking.processor';
import { IncidentCoordinationAdapter } from '../infrastructure/incident-coordination.adapter';
import { BookingsController, ShipmentsController } from './bookings.controller';

/** @Global: `trips` (Fase 4) inyecta INCIDENT_COORDINATION sin importar el módulo. */
@Global()
@Module({
  imports: [BackhaulEngineModule, IamKycInfrastructureModule],
  controllers: [ShipmentsController, BookingsController],
  providers: [
    PublishShipmentRequestUseCase,
    ListShipmentRequestsUseCase,
    ConfirmBackhaulBookingUseCase,
    ReleaseOperationalAdvanceUseCase,
    CompleteDeliveryWithPodUseCase,
    WithdrawCarrierBalanceUseCase,
    TariffNegotiationService,
    AdvancePoolBookingUseCase,
    PoolBookingProcessor,
    CompanyRoleGuard,
    IncidentCoordinationAdapter,
    { provide: INCIDENT_COORDINATION, useExisting: IncidentCoordinationAdapter },
    ShipmentRequestSqlRepository,
    ShipmentRequestQuerySqlRepository,
    BookingSqlRepository,
    EscrowSqlRepository,
    BalanceSqlRepository,
    DeliveryProofSqlRepository,
    { provide: SHIPMENT_REQUEST_REPOSITORY, useExisting: ShipmentRequestSqlRepository },
    { provide: SHIPMENT_REQUEST_QUERY_REPOSITORY, useExisting: ShipmentRequestQuerySqlRepository },
    { provide: BOOKING_REPOSITORY, useExisting: BookingSqlRepository },
    { provide: ESCROW_REPOSITORY, useExisting: EscrowSqlRepository },
    { provide: BALANCE_REPOSITORY, useExisting: BalanceSqlRepository },
    { provide: DELIVERY_PROOF_REPOSITORY, useExisting: DeliveryProofSqlRepository },
    {
      provide: ESCROW_CONFIG,
      useFactory: (config: ConfigService): EscrowConfig => ({
        commissionBps: Number(config.get<number>('platform.commissionBps') ?? 1000),
        advanceBps: Number(config.get<number>('platform.escrowAdvanceBps') ?? 3500),
        fleetPoolWindowMin: Number(config.get<number>('platform.fleetPoolWindowMin') ?? 30),
        pickupGeofenceRadiusM: 1000,
      }),
      inject: [ConfigService],
    },
  ],
  exports: [
    INCIDENT_COORDINATION,
    PoolBookingProcessor,
    ConfirmBackhaulBookingUseCase,
    PublishShipmentRequestUseCase,
    ReleaseOperationalAdvanceUseCase,
    CompleteDeliveryWithPodUseCase,
    WithdrawCarrierBalanceUseCase,
    TariffNegotiationService,
  ],
})
export class BookingsEscrowModule {}
