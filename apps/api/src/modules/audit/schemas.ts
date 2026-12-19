import { z } from 'zod';

export const auditResourceTypeEnum = z.enum(['incident', 'project', 'service', 'team', 'user', 'organization']);

export const auditQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(25),
  search: z.string().trim().max(100).optional(),
  userId: z.string().uuid().optional(),
  resourceType: auditResourceTypeEnum.optional(),
});

export type AuditQueryInput = z.infer<typeof auditQuerySchema>;
