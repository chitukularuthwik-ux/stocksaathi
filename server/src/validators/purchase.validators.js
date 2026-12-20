import { z } from 'zod';
import { PURCHASE_STATUSES } from '../models/Purchase.js';
import { todayInIndia } from '../utils/dates.js';

const isBlank = (v) => typeof v === 'string' && v.trim() === '';
const blankToUndefined = (v) => (isBlank(v) ? undefined : v);

const toNumber = (v) => {
  const t = blankToUndefined(v);
  return typeof t === 'string' && Number.isFinite(Number(t)) ? Number(t) : t;
};

const hasAtMost = (places) => (n) =>
  Math.abs(n * 10 ** places - Math.round(n * 10 ** places)) < 1e-6;

const isRealDate = (value) => {
  const date = new Date(value + 'T00:00:00.000Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const requiredObjectId = (label) =>
  z.preprocess(
    (v) => (v == null ? '' : v),
    z
      .string({ message: `${label} id must be text` })
      .trim()
      .min(1, `${label} is required`)
      .regex(/^[0-9a-fA-F]{24}$/, `Invalid ${label.toLowerCase()} id`)
  );

const optionalObjectId = (label) =>
  z.preprocess(
    blankToUndefined,
    z
      .string({ message: `${label} id must be text` })
      .trim()
      .regex(/^[0-9a-fA-F]{24}$/, `Invalid ${label.toLowerCase()} id`)
      .optional()
  );

const requiredNumber = (schema, label) =>
  z
    .any()
    .refine((v) => v !== undefined && v !== null && !isBlank(v), `${label} is required`)
    .pipe(z.preprocess(toNumber, schema));

const costPrice = requiredNumber(
  z
    .number({ message: 'Cost price must be a number' })
    .min(0, 'Cost price cannot be negative')
    .max(10_000_000, 'Cost price is too large')
    .refine(hasAtMost(2), 'Cost price can have at most 2 decimal places'),
  'Cost price'
);

const quantity = requiredNumber(
  z
    .number({ message: 'Quantity must be a number' })
    .min(0.001, 'Quantity must be more than zero')
    .max(1_000_000, 'Quantity is too large')
    .refine(hasAtMost(3), 'Quantity can have at most 3 decimal places'),
  'Quantity'
);

const expiryDate = z.preprocess(
  blankToUndefined,
  z
    .string({ message: 'Expiry date must be text' })
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expiry date must be written like 2027-03-31')
    .refine(isRealDate, 'Expiry date is not a real date')
    .refine((v) => v >= todayInIndia(), 'Expiry date has already passed')
    .transform((v) => new Date(v + 'T00:00:00.000Z'))
    .optional()
);

const purchaseDate = z.preprocess(
  blankToUndefined,
  z
    .string({ message: 'Purchase date must be text' })
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2})?)?$/, 'Purchase date must be written like 2026-12-20')
    .refine(
      (v) => (v.length === 10 ? isRealDate(v) : !Number.isNaN(Date.parse(v))),
      'Purchase date is not a real date'
    )
    .refine((v) => Date.parse(v) <= Date.now() + 24 * 60 * 60 * 1000, 'Purchase date cannot be in the future')
    .transform((v) => new Date(v))
    .optional()
);

const purchaseItemSchema = z.object({
  productId: requiredObjectId('Product'),
  quantity,
  costPrice,
  batchNumber: z.preprocess(
    blankToUndefined,
    z.string({ message: 'Batch number must be text' }).trim().max(40, 'Batch number must be at most 40 characters').optional()
  ),
  expiryDate,
});

export const createPurchaseSchema = z.object({
  supplierId: requiredObjectId('Supplier'),
  invoiceNumber: z.preprocess(
    blankToUndefined,
    z.string({ message: 'Invoice number must be text' }).trim().max(40, 'Invoice number must be at most 40 characters').optional()
  ),
  purchaseDate,
  items: z
    .array(purchaseItemSchema, { message: 'items must be a list of products' })
    .min(1, 'A purchase needs at least 1 product')
    .max(200, 'A purchase can have at most 200 products'),
  notes: z.preprocess(
    blankToUndefined,
    z.string({ message: 'Notes must be text' }).trim().max(500, 'Notes must be at most 500 characters').optional()
  ),
});

const calendarDate = (label) =>
  z.preprocess(
    blankToUndefined,
    z
      .string({ message: `${label} must be text` })
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be written like 2026-12-20`)
      .refine(isRealDate, `${label} is not a real date`)
      .optional()
  );

const queryInt = (label, min, max) =>
  z.preprocess(
    toNumber,
    z
      .number({ message: `${label} must be a whole number` })
      .int(`${label} must be a whole number`)
      .min(min, `${label} must be at least ${min}`)
      .max(max, `${label} must be at most ${max}`)
      .optional()
  );

const SORTS = ['purchaseDate', '-purchaseDate', 'totalAmount', '-totalAmount', 'createdAt', '-createdAt'];

export const listPurchasesQuerySchema = z
  .object({
    page: queryInt('Page', 1, 100000),
    limit: queryInt('Limit', 1, 100),
    supplierId: optionalObjectId('Supplier'),
    from: calendarDate('from'),
    to: calendarDate('to'),
    status: z.preprocess(
      blankToUndefined,
      z.enum([...PURCHASE_STATUSES, 'all'], { message: 'Status must be received, cancelled or all' }).optional()
    ),
    sort: z.preprocess(
      blankToUndefined,
      z.enum(SORTS, { message: 'Sort must be one of: ' + SORTS.join(', ') }).optional()
    ),
  })
  .refine((d) => !(d.from && d.to && d.from > d.to), {
    message: '"from" date cannot be after "to" date',
    path: ['from'],
  });
