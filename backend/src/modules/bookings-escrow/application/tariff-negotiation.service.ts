import { Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import {
  ITransactionManager,
  TRANSACTION_MANAGER,
} from '@shared/application/ports/transaction-manager.interface';
import { EntityNotFoundError, ForbiddenGlobalRoleError, GlobalRole } from '@shared/domain';

export interface TariffNegotiationView {
  readonly id: string;
  readonly shipmentRequestId: string;
  readonly proposerRole: string;
  readonly proposerId: string;
  readonly proposedPriceUsd: string;
  readonly note: string | null;
  readonly status: string;
  readonly createdAt: string;
}

@Injectable()
export class TariffNegotiationService {
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
  ) {}

  public async propose(input: {
    readonly shipmentRequestId: string;
    readonly proposedPriceUsd: string;
    readonly note?: string;
    readonly actor: ActorContext;
  }): Promise<{ negotiationId: string }> {
    if (
      input.actor.globalRole !== GlobalRole.SHIPPER &&
      input.actor.globalRole !== GlobalRole.CARRIER_MEMBER
    ) {
      throw new ForbiddenGlobalRoleError([GlobalRole.SHIPPER, GlobalRole.CARRIER_MEMBER]);
    }
    const proposerRole = input.actor.globalRole === GlobalRole.SHIPPER ? 'SHIPPER' : 'CARRIER';
    const proposerId = input.actor.companyId ?? input.actor.userId;

    return this.transactions.runInTransaction(async (tx) => {
      const sr = await tx.query('SELECT id, status FROM shipment_requests WHERE id = $1', [
        input.shipmentRequestId,
      ]);
      if (sr.length === 0) throw new EntityNotFoundError('ShipmentRequest');
      const rows = await tx.query(
        `INSERT INTO tariff_negotiations
           (shipment_request_id, proposer_role, proposer_id, proposed_price_usd, note)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
          input.shipmentRequestId,
          proposerRole,
          proposerId,
          input.proposedPriceUsd,
          input.note?.trim() || null,
        ],
      );
      return { negotiationId: String(rows[0]?.id) };
    });
  }

  public async listByShipment(shipmentRequestId: string): Promise<readonly TariffNegotiationView[]> {
    return this.transactions.runInTransaction(async (tx) => {
      const rows = await tx.query(
        `SELECT id, shipment_request_id, proposer_role, proposer_id,
                proposed_price_usd::text AS proposed_price_usd, note, status, created_at
           FROM tariff_negotiations
          WHERE shipment_request_id = $1
          ORDER BY created_at DESC LIMIT 30`,
        [shipmentRequestId],
      );
      return rows.map((r) => ({
        id: String(r.id),
        shipmentRequestId: String(r.shipment_request_id),
        proposerRole: String(r.proposer_role),
        proposerId: String(r.proposer_id),
        proposedPriceUsd: String(r.proposed_price_usd),
        note: r.note ? String(r.note) : null,
        status: String(r.status),
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      }));
    });
  }

  /** Todo depende de que la transportista o chofer freelancer acepte el precio negociado. */
  public async respond(input: {
    readonly negotiationId: string;
    readonly decision: 'ACCEPTED' | 'REJECTED';
    readonly actor: ActorContext;
  }): Promise<{ ok: true; status: string; updatedPriceUsd?: string }> {
    if (input.actor.globalRole !== GlobalRole.CARRIER_MEMBER) {
      throw new ForbiddenGlobalRoleError([GlobalRole.CARRIER_MEMBER]);
    }
    return this.transactions.runInTransaction(async (tx) => {
      const rows = await tx.query(
        `SELECT id, shipment_request_id, proposed_price_usd::text AS proposed_price_usd, status
           FROM tariff_negotiations WHERE id = $1`,
        [input.negotiationId],
      );
      if (rows.length === 0) throw new EntityNotFoundError('TariffNegotiation');
      const neg = rows[0]!;
      const shipmentId = String(neg.shipment_request_id);
      if (String(neg.status) !== 'PENDING') {
        return { ok: true as const, status: String(neg.status) };
      }

      await tx.lock('shipment_requests', [shipmentId], 'id');
      await tx.query('UPDATE tariff_negotiations SET status = $2 WHERE id = $1', [
        input.negotiationId,
        input.decision,
      ]);

      if (input.decision === 'ACCEPTED') {
        const newPrice = String(neg.proposed_price_usd);
        await tx.query(
          `UPDATE shipment_requests SET offered_price_usd = $2 WHERE id = $1`,
          [shipmentId, newPrice],
        );
        return { ok: true as const, status: 'ACCEPTED', updatedPriceUsd: newPrice };
      }
      return { ok: true as const, status: 'REJECTED' };
    });
  }
}
