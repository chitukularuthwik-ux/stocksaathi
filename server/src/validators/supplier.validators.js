import { z } from 'zod';

const isBlank = (v) => typeof v === 'string' && v.trim() === '';
const blankToUndefined = (v) => (isBlank(v) ? undefined : v);
const blankToNull = (v) => (isBlank(v) ? null : v);

const toNumber = (v) => {
  const t = blankToUndefined(v);
  return typeof t === 'string' && Number.isFinite(Number(t)) ? Number(t) : t;
};

const clearable = (schema) =>
  z.preprocess(blankToNull, schema.nullable().optional());

const nameRule = (required) => {
  const base = z
    .string({ message: 'Supplier name must be text' })
    .trim()
    .min(1, required ? 'Supplier name is required' : 'Supplier name cannot be empty')
    .min(2, 'Supplier name must be at least 2 characters')
    .max(100, 'Supplier name must be at most 100 characters');
  return z.preprocess(
    (v) => (required ? (v == null ? '' : v) : v === null ? '' : v),
    required ? base : base.optional()
  );
};

const phoneBase = z
  .string({ message: 'Phone must be text' })
  .trim()
  .regex(/^\+?[0-9][0-9\s-]{6,14}$/, 'Enter a valid phone number');

const emailBase = z
  .string({ message: 'Email must be text' })
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(254, 'Email is too long');

const pincodeBase = z
  .string({ message: 'PIN code must be text' })
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code');

const leadTime = z.preprocess(
  toNumber,
  z
    .number({ message: 'Lead time must be a whole number of days' })
    .int('Lead time must be a whole number of days')
    .min(0, 'Lead time cannot be negative')
    .max(60, 'Lead time must be at most 60 days')
    .optional()
);

const objectId = z
  .string({ message: 'Product id must be text' })
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid product id');

const createAddress = z
  .object({
    line: z.preprocess(blankToUndefined, z.string().trim().max(200, 'Address is too long').optional()),
    city: z.preprocess(blankToUndefined, z.string().trim().max(60, 'City name is too long').optional()),
    state: z.preprocess(blankToUndefined, z.string().trim().max(60, 'State name is too long').optional()),
    pincode: z.preprocess(blankToUndefined, pincodeBase.optional()),
  })
  .optional();

const updateAddress = z
  .object({
    line: clearable(z.string().trim().max(200, 'Address is too long')),
    city: clearable(z.string().trim().max(60, 'City name is too long')),
    state: clearable(z.string().trim().max(60, 'State name is too long')),
    pincode: clearable(pincodeBase),
  })
  .optional();

export const createSupplierSchema = z.object({
  name: nameRule(true),
  phone: z.preprocess(blankToUndefined, phoneBase.optional()),
  email: z.preprocess(blankToUndefined, emailBase.optional()),
  address: createAddress,
  leadTimeDays: leadTime,
  notes: z.preprocess(blankToUndefined, z.string().trim().max(500, 'Notes must be at most 500 characters').optional()),
  productIds: z.array(objectId).max(100, 'At most 100 products at once').optional(),
});

const isSet = (v) => v !== undefined;
const hasChanges = (data) =>
  isSet(data.name) ||
  isSet(data.phone) ||
  isSet(data.email) ||
  isSet(data.leadTimeDays) ||
  isSet(data.notes) ||
  Object.values(data.address ?? {}).some(isSet);

export const updateSupplierSchema = z
  .object({
    name: nameRule(false),
    phone: clearable(phoneBase),
    email: clearable(emailBase),
    address: updateAddress,
    leadTimeDays: leadTime,
    notes: clearable(z.string().trim().max(500, 'Notes must be at most 500 characters')),
  })
  .refine(hasChanges, { message: 'Send at least one field to update', path: ['body'] });

export const associateProductsSchema = z.object({
  productIds: z
    .array(objectId, { message: 'productIds must be a list of product ids' })
    .min(1, 'Send at least one product id')
    .max(100, 'At most 100 products at once'),
});

const SORTS = ['name', '-name', 'leadTimeDays', '-leadTimeDays', 'createdAt', '-createdAt'];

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

export const listSuppliersQuerySchema = z.object({
  page: queryInt('Page', 1, 100000),
  limit: queryInt('Limit', 1, 100),
  search: z.preprocess(blankToUndefined, z.string().trim().max(60, 'Search is too long').optional()),
  status: z.preprocess(
    blankToUndefined,
    z.enum(['active', 'archived', 'all'], { message: 'Status must be active, archived or all' }).optional()
  ),
  sort: z.preprocess(blankToUndefined, z.enum(SORTS, { message: 'Sort must be one of: ' + SORTS.join(', ') }).optional()),
});
