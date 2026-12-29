import { z } from 'zod';

export const notificationQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(50).default(20),
});

export const notificationParamsSchema = z.object({
  id: z.string().uuid(),
});
