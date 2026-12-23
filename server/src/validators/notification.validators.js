import { z } from 'zod';

export const listNotificationsQuerySchema = z.object({
  status: z.enum(['all', 'active', 'resolved']).optional(),
  type: z.enum(['low_stock', 'out_of_stock', 'expiring_soon', 'expired', 'reorder_suggestion']).optional(),
  isRead: z.enum(['true', 'false']).optional(),
  sync: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});
