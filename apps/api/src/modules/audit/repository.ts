import type { Prisma } from '@prisma/client';
import { getDatabase } from '../../infrastructure/database/index.js';
import type { AuditQueryInput } from './schemas.js';

export class AuditRepository {
  /** Newest first, always scoped to the caller's organization. */
  async findAll(organizationId: string, query: AuditQueryInput) {
    const db = getDatabase();

    const where: Prisma.AuditLogWhereInput = { organizationId };

    if (query.resourceType) where.resourceType = query.resourceType;
    if (query.userId) where.userId = query.userId;

    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      where.OR = [
        { resourceLabel: contains },
        { action: contains },
        { details: contains },
        { user: { name: contains } },
      ];
    }

    const [data, total] = await Promise.all([
      db.auditLog.findMany({
        where,
        include: { user: { select: { id: true, name: true, email: true } } },
        // id breaks ties so rows created in the same instant keep a stable page order
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      db.auditLog.count({ where }),
    ]);

    return { data, total };
  }
}

export const auditRepository = new AuditRepository();
