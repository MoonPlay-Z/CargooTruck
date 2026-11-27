import { Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import { DriverNotification } from '../../domain/notification.entity';
import { INotificationRepository, NOTIFICATION_REPOSITORY } from '../../domain/ports';

@Injectable()
export class ListDriverNotificationsUseCase {
  constructor(
    @Inject(NOTIFICATION_REPOSITORY) private readonly repo: INotificationRepository,
  ) {}

  public execute(
    actor: ActorContext,
    unreadOnly = false,
  ): Promise<readonly DriverNotification[]> {
    return this.repo.findByDriver(actor.userId, unreadOnly);
  }
}
