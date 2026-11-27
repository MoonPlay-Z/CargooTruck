export enum NotificationType {
  RETURN_EMPTY = 'RETURN_EMPTY',
  AVAILABLE_SHIPMENT = 'AVAILABLE_SHIPMENT',
}

export interface DriverNotification {
  readonly id: string;
  readonly driverId: string;
  readonly type: NotificationType;
  readonly payload: Record<string, unknown>;
  readonly isRead: boolean;
  readonly createdAt: Date;
}
