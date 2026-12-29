import { notificationRepository } from './repository.js';
import { NotFoundError } from '../../infrastructure/errors.js';

export class NotificationService {
  async findRecent(organizationId: string, userId: string, limit: number) {
    const [items, unreadCount] = await Promise.all([
      notificationRepository.findRecent(organizationId, userId, limit),
      notificationRepository.countUnread(organizationId, userId),
    ]);
    // The count covers everything unread, not only the ones returned
    return { items, unreadCount };
  }

  async markRead(organizationId: string, userId: string, id: string) {
    if (!(await notificationRepository.markRead(organizationId, userId, id))) {
      throw new NotFoundError('Notification not found');
    }
  }

  async markAllRead(organizationId: string, userId: string) {
    await notificationRepository.markAllRead(organizationId, userId);
  }
}

export const notificationService = new NotificationService();
