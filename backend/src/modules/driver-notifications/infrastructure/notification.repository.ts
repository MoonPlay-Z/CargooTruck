import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATA_SOURCE } from '@shared/infrastructure/persistence/data-source';
import { DriverNotification, NotificationType } from '../domain/notification.entity';
import { INotificationRepository, NewDriverNotification } from '../domain/ports';

type Row = Record<string, unknown>;

@Injectable()
export class NotificationSqlRepository implements INotificationRepository {
  constructor(@Inject(DATA_SOURCE) private readonly dataSource: DataSource) {}

  public async insert(notification: NewDriverNotification): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO driver_notifications (driver_id, type, payload)
       VALUES ($1, $2::notification_type, $3::jsonb)`,
      [notification.driverId, notification.type, JSON.stringify(notification.payload)],
    );
  }

  public async findByDriver(
    driverId: string,
    unreadOnly = false,
  ): Promise<readonly DriverNotification[]> {
    const filter = unreadOnly ? ' AND is_read = false' : '';
    const rows = (await this.dataSource.query(
      `SELECT id, driver_id, type, payload, is_read, created_at
         FROM driver_notifications
        WHERE driver_id = $1${filter}
        ORDER BY created_at DESC
        LIMIT 50`,
      [driverId],
    )) as Row[];
    return rows.map((r) => ({
      id: String(r.id),
      driverId: String(r.driver_id),
      type: String(r.type) as NotificationType,
      payload:
        typeof r.payload === 'object' && r.payload !== null
          ? (r.payload as Record<string, unknown>)
          : {},
      isRead: r.is_read === true,
      createdAt:
        r.created_at instanceof Date ? r.created_at : new Date(String(r.created_at)),
    }));
  }

  public async markAsRead(id: string, driverId: string): Promise<boolean> {
    const rows = (await this.dataSource.query(
      `UPDATE driver_notifications
          SET is_read = true
        WHERE id = $1 AND driver_id = $2
        RETURNING id`,
      [id, driverId],
    )) as Row[];
    return rows.length > 0;
  }

  public async markAllAsRead(driverId: string): Promise<number> {
    const rows = (await this.dataSource.query(
      `UPDATE driver_notifications
          SET is_read = true
        WHERE driver_id = $1 AND is_read = false
        RETURNING id`,
      [driverId],
    )) as Row[];
    return rows.length;
  }

  public async markReturnToBaseAutonomous(driverId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE carrier_company_members
          SET driver_status = 'AVAILABLE',
              operational_phase = 'AUTONOMOUS'
        WHERE user_id = $1 AND is_active = true`,
      [driverId],
    );
  }
}
