import { Inject, Injectable } from '@nestjs/common';
import { INotificationRepository, NOTIFICATION_REPOSITORY } from '../../domain/ports';
import { NotificationType } from '../../domain/notification.entity';

export interface CreateDriverNotificationInput {
  readonly driverId: string;
  readonly type: NotificationType;
  readonly payload: Record<string, unknown>;
}

/** Caso de uso para crear una notificación en el teléfono del chofer. */
@Injectable()
export class CreateDriverNotificationUseCase {
  constructor(
    @Inject(NOTIFICATION_REPOSITORY) private readonly repo: INotificationRepository,
  ) {}

  public async execute(input: CreateDriverNotificationInput): Promise<void> {
    await this.repo.insert({
      driverId: input.driverId,
      type: input.type,
      payload: input.payload,
    });
  }
}
