import { Inject, Injectable } from '@nestjs/common';
import {
  INotificationPort,
  NOTIFICATION_PORT,
} from '@shared/application/ports/ports';
import { IRealtimeEmitter } from '../application/ports';
import { TelemetryGateway } from './telemetry.gateway';

/** Puente entre los casos de uso y las salas WS + FCM. */
@Injectable()
export class RealtimeEmitter implements IRealtimeEmitter {
  constructor(
    private readonly gateway: TelemetryGateway,
    @Inject(NOTIFICATION_PORT) private readonly notifications: INotificationPort,
  ) {}

  public async emitToTrip(
    tripId: string,
    event: string,
    payload: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    this.gateway.emitToRoom(`trip:${tripId}`, event, payload);
  }

  public async emitToCompany(
    companyRif: string,
    event: string,
    payload: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    this.gateway.emitToRoom(`company:${companyRif}`, event, payload);
  }

  public async emitToControlTower(
    event: string,
    payload: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    this.gateway.emitToRoom('control-tower', event, payload);
  }

  public async notifyRoles(
    companyRif: string,
    roles: readonly string[],
    title: string,
    body: string,
  ): Promise<void> {
    await this.notifications.sendToCompanyRoles(companyRif, roles, title, body);
  }

  public async notifyShipper(tripId: string, title: string, body: string): Promise<void> {
    // La sala trip:{tripId} es EXCLUSIVAMENTE de la industria.
    this.gateway.emitToRoom(`trip:${tripId}`, 'security.alert', { title, body });
  }
}
