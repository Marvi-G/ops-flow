import { getDatabase } from '../../infrastructure/database/index.js';
import { getLogger } from '../../infrastructure/logger/index.js';

export interface NotifyInput {
  organizationId: string;
  /** Who caused it. They are never notified about their own action. */
  actorId: string;
  /** Who might care. Duplicates, blanks and people no longer in the organization are dropped. */
  recipientIds: (string | null | undefined)[];
  type: 'incident' | 'assignment';
  title: string;
  description?: string;
  /** Path in the web app, e.g. /incidents/<id> */
  link: string;
}

/**
 * Creates one notification per recipient.
 *
 * Call it AFTER the change succeeded. Like the activity log, a failure here is logged and
 * swallowed: it must never turn a successful save into an error.
 */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    const wanted = [...new Set(input.recipientIds)].filter(
      (id): id is string => !!id && id !== input.actorId
    );
    if (wanted.length === 0) return;

    const db = getDatabase();
    const members = await db.organizationMember.findMany({
      where: { organizationId: input.organizationId, userId: { in: wanted } },
      select: { userId: true },
    });
    if (members.length === 0) return;

    await db.notification.createMany({
      data: members.map(({ userId }) => ({
        organizationId: input.organizationId,
        userId,
        type: input.type,
        title: input.title,
        description: input.description ?? null,
        link: input.link,
      })),
    });
  } catch (error) {
    getLogger().error({ error, type: input.type }, 'Failed to create notifications');
  }
}
