import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { verify } from 'jsonwebtoken';

interface Claims {
  sub?: string;
  globalRole?: string;
  companyId?: string | null;
  companyRoles?: string[];
}

/**
 * Salas WS aisladas por permisos:
 *  - `trip:{tripId}`     → SHIPPER (industria dueña de la carga).
 *  - `company:{rif}`     → COMPANY_OWNER / FLEET_DISPATCHER.
 *  - `control-tower`     → ADMIN.
 * El chofer NO se une a `trip:{tripId}`: en modo silencioso nunca se emite allí.
 */
@WebSocketGateway({ cors: { origin: '*' } })
export class TelemetryGateway implements OnGatewayConnection {
  private readonly logger = new Logger(TelemetryGateway.name);

  @WebSocketServer()
  private server!: Server;

  constructor(private readonly config: ConfigService) {}

  public handleConnection(client: Socket): void {
    const raw = client.handshake.auth?.token as string | undefined;
    if (raw === undefined) {
      client.disconnect(true);
      return;
    }
    let claims: Claims;
    try {
      claims = verify(raw, this.config.get<string>('jwt.secret') ?? 'dev-only-insecure-secret') as Claims;
    } catch {
      client.disconnect(true);
      return;
    }

    if (claims.globalRole === 'ADMIN') {
      client.join('control-tower');
    }
    if (claims.companyId !== null && claims.companyId !== undefined) {
      const privileged = (claims.companyRoles ?? []).some(
        (r) => r === 'COMPANY_OWNER' || r === 'FLEET_DISPATCHER',
      );
      if (privileged) client.join(`company:${claims.companyId}`);
    }
    // Sólo la industria se une a la sala del viaje.
    const tripId = client.handshake.query?.tripId;
    if (claims.globalRole === 'SHIPPER' && typeof tripId === 'string') {
      client.join(`trip:${tripId}`);
    }
    this.logger.debug(`Socket ${client.id} unido a salas según rol ${claims.globalRole ?? 'n/a'}`);
  }

  public emitToRoom(
    room: string,
    event: string,
    payload: Readonly<Record<string, unknown>>,
  ): void {
    if (this.server === undefined) return;
    this.server.to(room).emit(event, payload);
  }
}
