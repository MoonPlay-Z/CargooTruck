import { DriverNotification, NotificationType } from './notification.entity';

export interface NewDriverNotification {
  readonly driverId: string;
  readonly type: NotificationType;
  readonly payload: Record<string, unknown>;
}

export interface INotificationRepository {
  insert(notification: NewDriverNotification): Promise<void>;
  findByDriver(driverId: string, unreadOnly?: boolean): Promise<readonly DriverNotification[]>;
  markAsRead(id: string, driverId: string): Promise<boolean>;
  markAllAsRead(driverId: string): Promise<number>;
  markReturnToBaseAutonomous(driverId: string): Promise<void>;
}

export const NOTIFICATION_REPOSITORY = Symbol('INotificationRepository');
