import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import {
  DOMAIN_EVENT_BUS,
  ID_GENERATOR,
  IIdGenerator,
} from '@shared/application/ports/ports';
import {
  DomainEvent,
  DomainEventBus,
  ForbiddenGlobalRoleError,
  GeoPoint,
  GlobalRole,
  Money,
  TripModality,
  EntityNotFoundError,
  UnverifiedActorDomainError,
  VerificationStatus,
} from '@shared/domain';
import { IShipperProfileRepository } from '@modules/iam-kyc/domain';
import { SHIPPER_PROFILE_REPOSITORY } from '@modules/iam-kyc/application/tokens';
import { ShipmentRequestPublishedEvent } from '../../domain';
import { PublishShipmentRequestDto } from '../dto';
import { IShipmentRequestRepository } from '../ports';
import { SHIPMENT_REQUEST_REPOSITORY } from '../tokens';

export interface PublishShipmentRequestInput {
  readonly dto: PublishShipmentRequestDto;
  readonly actor: ActorContext;
}
export interface PublishShipmentRequestResult {
  readonly shipmentRequestId: string;
  readonly offeredPriceUsd: string;
}

/** Publicada por SHIPPER. Dispara el matching vía Outbox → `backhaul-matching`. */
@Injectable()
export class PublishShipmentRequestUseCase
  implements UseCase<PublishShipmentRequestInput, PublishShipmentRequestResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(SHIPMENT_REQUEST_REPOSITORY) private readonly shipments: IShipmentRequestRepository,
    @Inject(SHIPPER_PROFILE_REPOSITORY) private readonly shippers: IShipperProfileRepository,
  ) {}

  public async execute(
    input: PublishShipmentRequestInput,
  ): Promise<PublishShipmentRequestResult> {
    if (input.actor.globalRole !== GlobalRole.SHIPPER) {
      throw new ForbiddenGlobalRoleError([GlobalRole.SHIPPER]);
    }
    const shipperId = input.actor.companyId;
    if (shipperId === null) {
      throw new ForbiddenGlobalRoleError([GlobalRole.SHIPPER]);
    }
    const dto = input.dto;
    const pickupStart = new Date(dto.pickupWindowStart);
    const pickupEnd = new Date(dto.pickupWindowEnd);
    if (pickupEnd.getTime() <= pickupStart.getTime()) {
      throw new BadRequestException(
        'La fecha límite de recogida debe ser posterior a la fecha de inicio.',
      );
    }
    const offeredPrice = Money.fromDecimal(dto.offeredPriceUsd);
    const id = this.ids.newId();

    return this.transactions.runInTransaction(async (tx) => {
      const shipper = await this.shippers.findByRifForUpdate(shipperId);
      if (shipper === null) throw new EntityNotFoundError('ShipperProfile');
      if (shipper.verificationStatus !== VerificationStatus.VERIFIED) {
        throw new UnverifiedActorDomainError('ShipperProfile');
      }

      await this.shipments.insert(tx, {
        id,
        shipperId,
        originWkt: new GeoPoint(dto.origin.lat, dto.origin.lng).toWkt(),
        destinationWkt: new GeoPoint(dto.destination.lat, dto.destination.lng).toWkt(),
        requiredBodyType: dto.requiredBodyType,
        weightKg: dto.weightKg,
        volumeM3: dto.volumeM3 ?? null,
        pickupWindowStart: new Date(dto.pickupWindowStart),
        pickupWindowEnd: new Date(dto.pickupWindowEnd),
        offeredPriceUsd: offeredPrice.decimal,
        tripModality: dto.tripModality ?? TripModality.ONE_WAY,
        originAddress: dto.originAddress?.trim() || null,
        destinationAddress: dto.destinationAddress?.trim() || null,
        productType: dto.productType?.trim() || null,
        cargoQuantity: dto.cargoQuantity ?? null,
        allowSharedSpace: dto.allowSharedSpace ?? false,
      });
      const notificationPayload = JSON.stringify({
        shipmentRequestId: id,
        requiredBodyType: dto.requiredBodyType,
        weightKg: dto.weightKg,
        offeredPriceUsd: offeredPrice.decimal,
        originAddress: dto.originAddress?.trim() || null,
        destinationAddress: dto.destinationAddress?.trim() || null,
        message: 'Nueva carga disponible compatible con tu retorno o ruta autónoma.',
      });
      await tx.query(
        `INSERT INTO driver_notifications (driver_id, type, payload)
         SELECT DISTINCT user_id, 'AVAILABLE_SHIPMENT', $1::jsonb
           FROM carrier_company_members
          WHERE is_active = true
            AND operational_phase IN ('DISPONIBLE_RETORNO', 'AUTONOMOUS')`,
        [notificationPayload],
      );
      const domainEvents: DomainEvent[] = [
        new ShipmentRequestPublishedEvent(id, shipperId),
      ];
      await this.events.publish(domainEvents, null);
      return { shipmentRequestId: id, offeredPriceUsd: offeredPrice.decimal };
    });
  }
}
