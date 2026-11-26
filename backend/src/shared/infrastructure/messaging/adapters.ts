import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import {
  IClock,
  IIdGenerator,
  IMqttPort,
  INotificationPort,
  IObjectStoragePort,
  IPasswordHasher,
} from '@shared/application/ports/ports';

/** Reloj real (inyectable para tests deterministas). */
@Injectable()
export class SystemClock implements IClock {
  public now(): Date {
    return new Date();
  }
}

/** UUID v4 del core de Node 20. */
@Injectable()
export class CryptoIdGenerator implements IIdGenerator {
  public newId(): string {
    return globalThis.crypto.randomUUID();
  }
}

/** scrypt (core de Node): `hashHex:saltHex`. Sin dependencias externas en Fase 1. */
@Injectable()
export class ScryptPasswordHasher implements IPasswordHasher {
  public async hash(plain: string): Promise<string> {
    const salt = randomBytes(16);
    const derived = scryptSync(plain, salt, 64);
    return `${derived.toString('hex')}:${salt.toString('hex')}`;
  }

  public async verify(plain: string, stored: string): Promise<boolean> {
    const [hashHex, saltHex] = stored.split(':');
    if (hashHex === undefined || saltHex === undefined) return false;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = scryptSync(plain, Buffer.from(saltHex, 'hex'), expected.length);
    return timingSafeEqual(expected, actual);
  }
}

/**
 * Adaptadores `Null*` para desarrollo: cumplen el puerto sin credenciales externas.
 * Las implementaciones reales (firebase-admin / mqtt / @aws-sdk) se registran en Fase 5
 * cambiando ÚNICAMENTE el binding en `shared.module.ts`.
 */
@Injectable()
export class NullNotificationPort implements INotificationPort {
  private readonly logger = new Logger(NullNotificationPort.name);

  public async sendToUser(
    userId: string,
    title: string,
    body: string,
    _data?: Readonly<Record<string, string>>,
  ): Promise<void> {
    this.logger.debug(`[FCM→user] ${title}: ${body} (destinatario omitido en logs)`);
    void userId;
  }

  public async sendToCompanyRoles(
    companyId: string,
    roles: readonly string[],
    title: string,
    body: string,
  ): Promise<void> {
    this.logger.debug(`[FCM→empresa] ${title}: ${body} (roles ${roles.join(',')})`);
    void companyId;
  }

  public async emitToRoom(
    room: string,
    event: string,
    _payload: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    this.logger.debug(`[WS→${room}] ${event}`);
  }
}

@Injectable()
export class NullObjectStoragePort implements IObjectStoragePort {
  public readonly bucket = 'sin-retorno-compliance';

  public async presignUpload(key: string, _contentType: string): Promise<string> {
    return `null://upload/${encodeURIComponent(key)}`;
  }
  public publicUrl(key: string): string {
    return `null://storage/${encodeURIComponent(key)}`;
  }
}

@Injectable()
export class NullMqttPort implements IMqttPort {
  private readonly logger = new Logger(NullMqttPort.name);
  public async publish(topic: string, _payload: Readonly<Record<string, unknown>>): Promise<void> {
    this.logger.debug(`[MQTT→${topic}] (sin broker en dev)`);
  }
}
