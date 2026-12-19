import { getDatabase } from '../../infrastructure/database/index.js';
import { getLogger } from '../../infrastructure/logger/index.js';

export type AuditResourceType = 'incident' | 'project' | 'service' | 'team' | 'user' | 'organization';

export interface AuditEntry {
  organizationId: string;
  /** Who did it. */
  userId: string | null;
  /** Reads as a verb phrase after the person's name, e.g. "changed severity". */
  action: string;
  resourceType: AuditResourceType;
  resourceId: string;
  /** What it was done to, e.g. "INC-104" or a project name. */
  resourceLabel?: string | null;
  /** Extra context shown after the label, e.g. "from medium to critical". */
  details?: string | null;
}

/**
 * Writes one line to the activity log.
 *
 * Call it AFTER the change succeeded. A failure here is logged and swallowed on purpose:
 * a broken log must never turn a successful save into an error for the person using the app.
 */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    const db = getDatabase();
    await db.auditLog.create({
      data: {
        organizationId: entry.organizationId,
        userId: entry.userId,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        resourceLabel: entry.resourceLabel ?? null,
        details: entry.details ?? null,
      },
    });
  } catch (error) {
    getLogger().error({ error, action: entry.action, resourceType: entry.resourceType }, 'Failed to write audit log');
  }
}

/** "partial_outage" -> "partial outage", for readable details. */
export const humanize = (value: string): string => value.replace(/_/g, ' ');
