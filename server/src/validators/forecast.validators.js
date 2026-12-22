import { z } from 'zod';

const objectIdRegex = /^[a-f\d]{24}$/i;

export const generateForecastsSchema = z.object({
  productIds: z
    .array(z.string().trim().regex(objectIdRegex, 'Invalid product ID'))
    .min(1)
    .max(200)
    .optional(),
  coverDays: z.number().int().min(1).max(60).optional(),
  lookbackDays: z.number().int().min(15).max(365).optional(),
  serviceZ: z.number().min(0).max(3.5).optional(),
});
