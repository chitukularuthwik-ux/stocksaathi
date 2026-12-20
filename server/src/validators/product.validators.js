import { z } from 'zod';
import { UNITS } from '../models/Product.js';
import { todayInIndia } from '../utils/dates.js';

// ---- Small helpers --------------------------------------------------------

const isBlank = (value) => typeof value === 'string' && value.trim() === '';
const blankToUndefined = (value) => (isBlank(value) ? undefined : value);
const blankToNull = (value) => (isBlank(value) ? null : value);
// A missing or null value counts as empty, so required fields say "is required".
const missingToEmpty = (value) => (value == null ? '' : value);
// For optional fields: leaving the field out is fine, but sending null is "empty".
const nullToEmpty = (value) => (value === null ? '' : value);

// "45.50" (text) becomes the number 45.5. Anything else is left for zod to judge.
const toNumber = (value) => {
  const text = blankToUndefined(value);
  return typeof text === 'string' && Number.isFinite(Number(text)) ? Number(text) : text;
};

const hasAtMost = (places) => (number) =>
  Math.abs(number * 10 ** places - Math.round(number * 10 ** places)) < 1e-6;

// ---- Building blocks ------------------------------------------------------

// Text that must be a real value. When required is false the field may be left out.
const text = (label, min, max, { required }) => {
  const base = z
    .string({ message: `${label} must be text` })
    .trim()
    .min(1, required ? `${label} is required` : `${label} cannot be empty`)
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);
  return z.preprocess(required ? missingToEmpty : nullToEmpty, required ? base : base.optional());
};

const price = (label) =>
  z
    .number({ message: `${label} must be a number` })
    .min(0, `${label} cannot be negative`)
    .max(10_000_000, `${label} is too large`)
    .refine(hasAtMost(2), `${label} can have at most 2 decimal places`);

const quantity = (label, minimum) =>
  z
    .number({ message: `${label} must be a number` })
    .min(minimum, minimum > 0 ? `${label} must be more than zero` : `${label} cannot be negative`)
    .max(1_000_000, `${label} is too large`)
    .refine(hasAtMost(3), `${label} can have at most 3 decimal places`);

// A number that must be sent. A missing or blank value says "is required";
// text such as "abc" says "must be a number".
const requiredNumber = (schema, label) =>
  z
    .any()
    .refine((value) => value !== undefined && value !== null && !isBlank(value), `${label} is required`)
    .pipe(z.preprocess(toNumber, schema));
const optionalNumber = (schema) => z.preprocess(toNumber, schema.optional());

const unit = z.preprocess(
  (value) => (typeof value === 'string' ? blankToUndefined(value.trim().toLowerCase()) : value),
  z.enum(UNITS, { message: 'Unit must be one of: ' + UNITS.join(', ') }).optional()
);

const skuRule = z.string().trim().max(40, 'SKU must be at most 40 characters');
const barcodeRule = z.string().trim().regex(/^\d{8,14}$/, 'Barcode must be 8 to 14 digits');

// A calendar date written like 2027-03-31.
const isRealDate = (value) => {
  const date = new Date(value + 'T00:00:00.000Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

// Becomes a Date at midnight UTC, so the same date is stored whatever the server's time zone.
const expiryDate = z.preprocess(
  blankToUndefined,
  z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expiry date must be written like 2027-03-31')
    .refine(isRealDate, 'Expiry date is not a real date')
    .refine((value) => value >= todayInIndia(), 'Expiry date has already passed')
    .transform((value) => new Date(value + 'T00:00:00.000Z'))
    .optional()
);

const receivedAt = z.preprocess(
  blankToUndefined,
  z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2})?)?$/, 'Received date must be written like 2026-12-20')
    .refine(
      (value) => (value.length === 10 ? isRealDate(value) : !Number.isNaN(Date.parse(value))),
      'Received date is not a real date'
    )
    .refine((value) => Date.parse(value) <= Date.now() + 24 * 60 * 60 * 1000, 'Received date cannot be in the future')
    .transform((value) => new Date(value))
    .optional()
);

const batchNumber = z.preprocess(
  blankToUndefined,
  z.string().trim().max(40, 'Batch number must be at most 40 characters').optional()
);

// ---- Adding a product -----------------------------------------------------

// Stock the shop already has when the product is added. It becomes the first batch.
const openingStock = z.preprocess(
  (value) => (value === null ? undefined : value),
  z
    .object({
      quantity: requiredNumber(quantity('Opening quantity', 0.001), 'Opening quantity'),
      costPrice: optionalNumber(price('Cost price')),
      expiryDate,
      batchNumber,
    })
    .optional()
);

export const createProductSchema = z
  .object({
    name: text('Product name', 2, 120, { required: true }),
    sku: z.preprocess(blankToUndefined, skuRule.optional()),
    barcode: z.preprocess(blankToUndefined, barcodeRule.optional()),
    category: z.preprocess(blankToUndefined, z.string().trim().max(60, 'Category must be at most 60 characters').optional()),
    unit,
    sellingPrice: requiredNumber(price('Selling price'), 'Selling price'),
    costPrice: optionalNumber(price('Cost price')),
    reorderLevel: optionalNumber(quantity('Reorder level', 0)),
    trackExpiry: z.boolean({ message: 'trackExpiry must be true or false' }).optional(),
    openingStock,
  })
  .refine((data) => !(data.trackExpiry && data.openingStock && !data.openingStock.expiryDate), {
    message: 'Expiry date is required when expiry tracking is on',
    path: ['openingStock', 'expiryDate'],
  });

// ---- Updating a product ---------------------------------------------------

const UPDATE_FIELDS = ['name', 'sku', 'barcode', 'category', 'unit', 'sellingPrice', 'costPrice', 'reorderLevel', 'trackExpiry'];

// Every field is optional: send only what you want to change. Send "" or null
// for sku or barcode to remove it. Stock is not here: it only changes through batches.
// shopId, stockQuantity, isActive and any other field not listed are dropped.
export const updateProductSchema = z
  .object({
    name: text('Product name', 2, 120, { required: false }),
    sku: z.preprocess(blankToNull, skuRule.nullable().optional()),
    barcode: z.preprocess(blankToNull, barcodeRule.nullable().optional()),
    category: text('Category', 1, 60, { required: false }),
    unit,
    sellingPrice: optionalNumber(price('Selling price')),
    costPrice: optionalNumber(price('Cost price')),
    reorderLevel: optionalNumber(quantity('Reorder level', 0)),
    trackExpiry: z.boolean({ message: 'trackExpiry must be true or false' }).optional(),
  })
  .refine((data) => UPDATE_FIELDS.some((field) => data[field] !== undefined), {
    message: 'Send at least one field to update',
    path: ['body'],
  });

// ---- Receiving stock (adding a batch) -------------------------------------

export const createBatchSchema = z.object({
  quantity: requiredNumber(quantity('Quantity', 0.001), 'Quantity'),
  costPrice: optionalNumber(price('Cost price')),
  expiryDate,
  batchNumber,
  receivedAt,
});

// ---- Listing products (the query string) ----------------------------------

const SORTS = ['name', '-name', 'sellingPrice', '-sellingPrice', 'stockQuantity', '-stockQuantity', 'createdAt', '-createdAt'];
export const PRODUCT_SORTS = SORTS;

const queryText = (label, max) =>
  z.preprocess(
    blankToUndefined,
    z.string({ message: `${label} must be text` }).trim().max(max, `${label} must be at most ${max} characters`).optional()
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

export const listProductsQuerySchema = z.object({
  page: queryInt('Page', 1, 100000),
  limit: queryInt('Limit', 1, 100),
  search: queryText('Search', 60),
  category: queryText('Category', 60),
  lowStock: z.preprocess(
    (value) => (value === 'true' ? true : value === 'false' ? false : blankToUndefined(value)),
    z.boolean({ message: 'lowStock must be true or false' }).optional()
  ),
  status: z.preprocess(
    blankToUndefined,
    z.enum(['active', 'archived', 'all'], { message: 'Status must be active, archived or all' }).optional()
  ),
  sort: z.preprocess(blankToUndefined, z.enum(SORTS, { message: 'Sort must be one of: ' + SORTS.join(', ') }).optional()),
});
