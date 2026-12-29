import { getDatabase } from '../../infrastructure/database/index.js';

// Every query is scoped to BOTH the organization and the person: you only ever
// see and change your own notifications for the organization you are working in.
export class NotificationRepository {
  async findRecent(organizationId: string, userId: string, limit: number) {
    const db = getDatabase();
    return db.notification.findMany({
      where: { organizationId, userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: { id: true, title: true, description: true, type: true, read: true, link: true, createdAt: true },
    });
  }

  async countUnread(organizationId: string, userId: string) {
    const db = getDatabase();
    return db.notification.count({ where: { organizationId, userId, read: false } });
  }

  /** Returns false when there is no such notification for this person. */
  async markRead(organizationId: string, userId: string, id: string) {
    const db = getDatabase();
    const result = await db.notification.updateMany({
      where: { id, organizationId, userId },
      data: { read: true },
    });
    return result.count > 0;
  }

  async markAllRead(organizationId: string, userId: string) {
    const db = getDatabase();
    await db.notification.updateMany({
      where: { organizationId, userId, read: false },
      data: { read: true },
    });
  }
}

export const notificationRepository = new NotificationRepository();
