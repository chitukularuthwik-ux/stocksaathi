import { z } from 'zod';
import { PAYMENT_METHODS, SALE_STATUSES } from '../models/Sale.js';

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

const objectId = z.preprocess(
  (v) => (v == null ? '' : v),
  z
    .string({ message: 'Product id must be text' })
    .trim()
    .min(1, 'Product id is required')
    .regex(/^[0-9a-fA-F]{24}$/, 'Invalid product id')
);

const money = (label) =>
  z
    .number({ message: `${label} must be a number` })
    .min(0, `${label} cannot be negative`)
    .max(10_000_000, `${label} is too large`)
    .refine(hasAtMost(2), `${label} can have at most 2 decimal places`);

const requiredNumber = (schema, label) =>
  z
    .any()
    .refine((v) => v !== undefined && v !== null && !isBlank(v), `${label} is required`)
    .pipe(z.preprocess(toNumber, schema));

const quantity = requiredNumber(
  z
    .number({ message: 'Quantity must be a number' })
    .min(0.001, 'Quantity must be more than zero')
    .max(1_000_000, 'Quantity is too large')
    .refine(hasAtMost(3), 'Quantity can have at most 3 decimal places'),
  'Quantity'
);

const saleItemSchema = z.object({
  productId: objectId,
  quantity,
  // Optional: defaults to the product's current sellingPrice if omitted.
  unitPrice: z.preprocess(toNumber, money('Unit selling price').optional()),
});

const soldAt = z.preprocess(
  blankToUndefined,
  z
    .string({ message: 'Sale date must be text' })
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2})?)?$/, 'Sale date must be written like 2026-12-20')
    .refine(
      (v) => (v.length === 10 ? isRealDate(v) : !Number.isNaN(Date.parse(v))),
      'Sale date is not a real date'
    )
    .refine((v) => Date.parse(v) <= Date.now() + 24 * 60 * 60 * 1000, 'Sale date cannot be in the future')
    .transform((v) => new Date(v))
    .optional()
);

export const createSaleSchema = z.object({
  items: z
    .array(saleItemSchema, { message: 'items must be a list of products' })
    .min(1, 'A sale needs at least 1 product')
    .max(200, 'A sale can have at most 200 products')
    .refine(
      (items) => new Set(items.map((i) => i.productId)).size === items.length,
      'Duplicate products in the same sale are not allowed; combine their quantities into one line'
    ),
  discount: z.preprocess(toNumber, money('Discount').optional()),
  paymentMethod: z.preprocess(
    (v) => (typeof v === 'string' ? blankToUndefined(v.trim().toLowerCase()) : v),
    z.enum(PAYMENT_METHODS, { message: 'Payment method must be one of: ' + PAYMENT_METHODS.join(', ') }).optional()
  ),
  soldAt,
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

const SORTS = ['soldAt', '-soldAt', 'totalAmount', '-totalAmount', 'createdAt', '-createdAt'];

export const listSalesQuerySchema = z
  .object({
    page: queryInt('Page', 1, 100000),
    limit: queryInt('Limit', 1, 100),
    from: calendarDate('from'),
    to: calendarDate('to'),
    paymentMethod: z.preprocess(
      (v) => (typeof v === 'string' ? blankToUndefined(v.trim().toLowerCase()) : v),
      z.enum(PAYMENT_METHODS, { message: 'Payment method must be one of: ' + PAYMENT_METHODS.join(', ') }).optional()
    ),
    status: z.preprocess(
      blankToUndefined,
      z.enum([...SALE_STATUSES, 'all'], { message: 'Status must be completed, cancelled or all' }).optional()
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

export const dailySummaryQuerySchema = z.object({
  date: calendarDate('date'),
});

export const monthlySummaryQuerySchema = z.object({
  month: z.preprocess(
    blankToUndefined,
    z
      .string({ message: 'month must be text' })
      .trim()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month must be written like 2026-12')
      .optional()
  ),
});
