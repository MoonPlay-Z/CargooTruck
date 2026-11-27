import { Module } from '@nestjs/common';
import { SharedModule } from '@shared/shared.module';
import { NOTIFICATION_REPOSITORY } from '../domain/ports';
import { NotificationSqlRepository } from '../infrastructure/notification.repository';
import { CreateDriverNotificationUseCase } from '../application/use-cases/create-driver-notification.use-case';
import { ListDriverNotificationsUseCase } from '../application/use-cases/list-driver-notifications.use-case';
import { MarkDriverNotificationReadUseCase } from '../application/use-cases/mark-driver-notification-read.use-case';
import { DriverNotificationsController } from './driver-notifications.controller';

@Module({
  imports: [SharedModule],
  controllers: [DriverNotificationsController],
  providers: [
    NotificationSqlRepository,
    { provide: NOTIFICATION_REPOSITORY, useExisting: NotificationSqlRepository },
    CreateDriverNotificationUseCase,
    ListDriverNotificationsUseCase,
    MarkDriverNotificationReadUseCase,
  ],
  exports: [CreateDriverNotificationUseCase],
})
export class DriverNotificationsModule {}
