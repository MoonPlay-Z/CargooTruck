import { Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import { INotificationRepository, NOTIFICATION_REPOSITORY } from '../../domain/ports';

@Injectable()
export class MarkDriverNotificationReadUseCase {
  constructor(
    @Inject(NOTIFICATION_REPOSITORY) private readonly repo: INotificationRepository,
  ) {}

  public async markOne(id: string, actor: ActorContext): Promise<{ readonly updated: boolean }> {
    const updated = await this.repo.markAsRead(id, actor.userId);
    return { updated };
  }

  public async markAll(actor: ActorContext): Promise<{ readonly count: number }> {
    const count = await this.repo.markAllAsRead(actor.userId);
    return { count };
  }

  public async completeReturnAutonomous(
    actor: ActorContext,
  ): Promise<{ readonly autonomous: boolean }> {
    await this.repo.markReturnToBaseAutonomous(actor.userId);
    return { autonomous: true };
  }
}
