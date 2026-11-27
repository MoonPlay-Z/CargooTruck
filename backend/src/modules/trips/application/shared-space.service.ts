import { Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import {
  ITransactionManager,
  TRANSACTION_MANAGER,
} from '@shared/application/ports/transaction-manager.interface';
import {
  CompanyMismatchDomainError,
  EntityNotFoundError,
  ForbiddenGlobalRoleError,
  GeoPoint,
  GlobalRole,
} from '@shared/domain';

export interface PublishSharedSpaceInput {
  readonly tripId: string;
  readonly enabled: boolean;
  readonly availableWeightKg?: string;
  readonly availableVolumeM3?: string;
  readonly actor: ActorContext;
}

export interface RequestSharedSpaceInput {
  readonly tripId: string;
  readonly origin: { readonly lat: number; readonly lng: number };
  readonly destination: { readonly lat: number; readonly lng: number };
  readonly originAddress?: string;
  readonly destinationAddress?: string;
  readonly productType: string;
  readonly quantity: number;
  readonly weightKg: string;
  readonly volumeM3?: string;
  readonly offeredPriceUsd: string;
  readonly actor: ActorContext;
}

export interface RespondSharedSpaceInput {
  readonly requestId: string;
  readonly decision: 'ACCEPTED' | 'REJECTED';
  readonly actor: ActorContext;
}

export interface SharedSpaceRequestView {
  readonly id: string;
  readonly tripId: string;
  readonly shipperId: string;
  readonly shipperName: string | null;
  readonly originAddress: string | null;
  readonly destinationAddress: string | null;
  readonly productType: string;
  readonly quantity: number;
  readonly weightKg: string;
  readonly volumeM3: string | null;
  readonly offeredPriceUsd: string;
  readonly status: string;
  readonly createdAt: string;
}

@Injectable()
export class SharedSpaceService {
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
  ) {}

  public async setSharedSpace(input: PublishSharedSpaceInput): Promise<{ ok: true }> {
    if (input.actor.globalRole !== GlobalRole.CARRIER_MEMBER || input.actor.companyId === null) {
      throw new ForbiddenGlobalRoleError([GlobalRole.CARRIER_MEMBER]);
    }
    return this.transactions.runInTransaction(async (tx) => {
      await tx.lock('trips', [input.tripId], 'id');
      const rows = await tx.query(
        'SELECT carrier_company_id FROM trips WHERE id = $1',
        [input.tripId],
      );
      if (rows.length === 0) throw new EntityNotFoundError('Trip');
      if (String(rows[0]?.carrier_company_id) !== input.actor.companyId) {
        throw new CompanyMismatchDomainError('Trip');
      }
      await tx.query(
        `UPDATE trips
            SET shared_space_enabled = $2,
                shared_available_weight_kg = $3,
                shared_available_volume_m3 = $4
          WHERE id = $1`,
        [
          input.tripId,
          input.enabled,
          input.availableWeightKg ?? null,
          input.availableVolumeM3 ?? null,
        ],
      );
      return { ok: true as const };
    }, input.actor.companyId);
  }

  public async requestSharedSpace(input: RequestSharedSpaceInput): Promise<{ requestId: string }> {
    if (input.actor.globalRole !== GlobalRole.SHIPPER || input.actor.companyId === null) {
      throw new ForbiddenGlobalRoleError([GlobalRole.SHIPPER]);
    }
    const originWkt = new GeoPoint(input.origin.lat, input.origin.lng).toWkt();
    const destWkt = new GeoPoint(input.destination.lat, input.destination.lng).toWkt();
    return this.transactions.runInTransaction(async (tx) => {
      const tripRows = await tx.query(
        'SELECT id, shared_space_enabled FROM trips WHERE id = $1',
        [input.tripId],
      );
      if (tripRows.length === 0) throw new EntityNotFoundError('Trip');
      if (tripRows[0]?.shared_space_enabled !== true) {
        throw new Error('Este viaje no tiene espacio compartido habilitado.');
      }
      const inserted = await tx.query(
        `INSERT INTO shared_space_requests
           (trip_id, shipper_id, origin_address, destination_address,
            origin_point, destination_point, product_type, quantity,
            weight_kg, volume_m3, offered_price_usd)
         VALUES ($1, $2, $3, $4, $5::geography, $6::geography, $7, $8, $9, $10, $11)
         RETURNING id`,
        [
          input.tripId,
          input.actor.companyId,
          input.originAddress?.trim() || null,
          input.destinationAddress?.trim() || null,
          originWkt,
          destWkt,
          input.productType.trim(),
          input.quantity,
          input.weightKg,
          input.volumeM3 ?? null,
          input.offeredPriceUsd,
        ],
      );
      return { requestId: String(inserted[0]?.id) };
    });
  }

  public async listRequests(
    tripId: string,
    actor: ActorContext,
  ): Promise<readonly SharedSpaceRequestView[]> {
    return this.transactions.runInTransaction(async (tx) => {
      const whereShipper =
        actor.globalRole === GlobalRole.SHIPPER && actor.companyId !== null
          ? ' AND r.shipper_id = $2'
          : '';
      const params =
        actor.globalRole === GlobalRole.SHIPPER && actor.companyId !== null
          ? [tripId, actor.companyId]
          : [tripId];
      const rows = await tx.query(
        `SELECT r.id, r.trip_id, r.shipper_id, ls.legal_name AS shipper_name,
                r.origin_address, r.destination_address, r.product_type, r.quantity,
                r.weight_kg::text AS weight_kg, r.volume_m3::text AS volume_m3,
                r.offered_price_usd::text AS offered_price_usd, r.status, r.created_at
           FROM shared_space_requests r
           LEFT JOIN legal_subjects ls ON ls.rif = r.shipper_id
          WHERE r.trip_id = $1${whereShipper}
          ORDER BY r.created_at DESC LIMIT 50`,
        params,
      );
      return rows.map((r) => ({
        id: String(r.id),
        tripId: String(r.trip_id),
        shipperId: String(r.shipper_id),
        shipperName: r.shipper_name ? String(r.shipper_name) : null,
        originAddress: r.origin_address ? String(r.origin_address) : null,
        destinationAddress: r.destination_address ? String(r.destination_address) : null,
        productType: String(r.product_type),
        quantity: Number(r.quantity),
        weightKg: String(r.weight_kg),
        volumeM3: r.volume_m3 ? String(r.volume_m3) : null,
        offeredPriceUsd: String(r.offered_price_usd),
        status: String(r.status),
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      }));
    });
  }

  public async respond(input: RespondSharedSpaceInput): Promise<{ ok: true; status: string }> {
    if (input.actor.globalRole !== GlobalRole.CARRIER_MEMBER || input.actor.companyId === null) {
      throw new ForbiddenGlobalRoleError([GlobalRole.CARRIER_MEMBER]);
    }
    return this.transactions.runInTransaction(async (tx) => {
      const reqRows = await tx.query(
        `SELECT id, trip_id, weight_kg, volume_m3, status
           FROM shared_space_requests WHERE id = $1`,
        [input.requestId],
      );
      if (reqRows.length === 0) throw new EntityNotFoundError('SharedSpaceRequest');
      const req = reqRows[0]!;
      const tripId = String(req.trip_id);
      await tx.lock('trips', [tripId], 'id');
      const tripRows = await tx.query(
        `SELECT carrier_company_id, shared_available_weight_kg, shared_available_volume_m3
           FROM trips WHERE id = $1`,
        [tripId],
      );
      if (tripRows.length === 0) throw new EntityNotFoundError('Trip');
      if (String(tripRows[0]?.carrier_company_id) !== input.actor.companyId) {
        throw new CompanyMismatchDomainError('Trip');
      }
      if (String(req.status) !== 'PENDING') {
        return { ok: true as const, status: String(req.status) };
      }

      await tx.query('UPDATE shared_space_requests SET status = $2 WHERE id = $1', [
        input.requestId,
        input.decision,
      ]);

      if (input.decision === 'ACCEPTED') {
        const curWeight = Number(tripRows[0]?.shared_available_weight_kg ?? 0);
        const reqWeight = Number(req.weight_kg ?? 0);
        const nextWeight = Math.max(0, curWeight - reqWeight).toFixed(2);
        const curVol = Number(tripRows[0]?.shared_available_volume_m3 ?? 0);
        const reqVol = Number(req.volume_m3 ?? 0);
        const nextVol = Math.max(0, curVol - reqVol).toFixed(2);
        await tx.query(
          `UPDATE trips
              SET shared_available_weight_kg = $2,
                  shared_available_volume_m3 = $3
            WHERE id = $1`,
          [tripId, nextWeight, nextVol],
        );
      }
      return { ok: true as const, status: input.decision };
    }, input.actor.companyId);
  }
}
