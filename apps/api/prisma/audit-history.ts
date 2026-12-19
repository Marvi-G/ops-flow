import type { PrismaClient } from '@prisma/client';

interface Described {
  action: string;
  details?: string;
}

/** Turns an incident timeline event into the wording used by the activity log. */
function describe(type: string, title: string, description: string | null, incidentTitle: string): Described {
  switch (type) {
    case 'created':
      return { action: 'created', details: incidentTitle };

    case 'status_change': {
      const to = /changed to (.+)$/i.exec(title)?.[1];
      return { action: 'changed status of', details: to ? `to ${to.toLowerCase()}` : title };
    }

    case 'severity_change': {
      const match = /from (\w+) to (\w+)/i.exec(title);
      return { action: 'changed severity of', details: match ? `from ${match[1]!.toLowerCase()} to ${match[2]!.toLowerCase()}` : title };
    }

    case 'assigned': {
      if (/unassigned/i.test(title)) return { action: 'unassigned' };
      const person = /^(.+?) assigned as responder$/i.exec(title)?.[1] ?? /^Assigned to (.+)$/i.exec(title)?.[1];
      return { action: 'assigned', details: person ? `to ${person}` : title };
    }

    case 'comment':
      return { action: 'commented on' };

    case 'note':
      return { action: 'added a note to', details: title };

    case 'resolved':
      return { action: 'resolved' };

    default:
      return { action: 'updated', details: description ?? title };
  }
}

/**
 * Fills the activity log from the incident timelines that already exist, so a seeded or
 * long-running database does not start with an empty Activity page. It only runs while the
 * organization has no activity entries at all, so running it twice does nothing the second time.
 * Returns how many entries it wrote.
 */
export async function backfillAudit(prisma: PrismaClient, organizationId: string): Promise<number> {
  if ((await prisma.auditLog.count({ where: { organizationId } })) > 0) return 0;

  const events = await prisma.incidentEvent.findMany({
    where: { incident: { organizationId } },
    include: { incident: { select: { id: true, number: true, title: true } } },
    orderBy: { createdAt: 'asc' },
  });

  if (events.length === 0) return 0;

  const result = await prisma.auditLog.createMany({
    data: events.map((event) => {
      const { action, details } = describe(event.type, event.title, event.description, event.incident.title);
      return {
        organizationId,
        userId: event.userId,
        action,
        resourceType: 'incident',
        resourceId: event.incident.id,
        resourceLabel: `INC-${event.incident.number}`,
        details: details ?? null,
        createdAt: event.createdAt,
      };
    }),
  });

  return result.count;
}
