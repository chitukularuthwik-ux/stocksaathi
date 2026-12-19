import { z } from 'zod';
import { BUSINESS_TYPES } from '../constants/businessTypes.js';

// Blank text means "remove this value", so it becomes null.
const blankToNull = (value) => (typeof value === 'string' && value.trim() === '' ? null : value);

// Optional text. Leave it out to keep the old value, or send "" (or null) to clear it.
const clearable = (schema, prepare = (value) => value) =>
  z.preprocess((value) => prepare(blankToNull(value)), schema.nullable().optional());

// "+91 98765-43210", "098765 43210" and "9876543210" all become 9876543210.
const cleanPhone = (value) => {
  if (typeof value !== 'string') return value;
  const compact = value.replace(/[\s-]/g, '');
  const match = compact.match(/^(?:\+91|91|0)?([6-9]\d{9})$/);
  return match ? match[1] : compact;
};

// "General Store" and "general-store" both become general_store.
const cleanBusinessType = (value) =>
  typeof value === 'string' ? value.trim().toLowerCase().replace(/[\s-]+/g, '_') : value;

// A name must be a real name. Unlike the optional fields it cannot be cleared.
const requiredName = (label, min, max) =>
  z.preprocess(
    (value) => (value === null ? '' : value),
    z
      .string()
      .trim()
      .min(1, `${label} cannot be empty`)
      .min(min, `${label} must be at least ${min} characters`)
      .max(max, `${label} must be at most ${max} characters`)
      .optional()
  );

const phone = clearable(
  z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
  cleanPhone
);

const address = z
  .object({
    line: clearable(z.string().trim().max(200, 'Address is too long')),
    city: clearable(z.string().trim().max(60, 'City name is too long')),
    state: clearable(z.string().trim().max(60, 'State name is too long')),
    pincode: clearable(z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code')),
  })
  .optional();

const owner = z
  .object({
    name: requiredName('Owner name', 2, 80),
    phone,
  })
  .optional();

const isSet = (value) => value !== undefined;

// A request that changes nothing is almost certainly a mistake.
const hasChanges = (data) =>
  isSet(data.name) ||
  isSet(data.phone) ||
  isSet(data.businessType) ||
  Object.values(data.address ?? {}).some(isSet) ||
  Object.values(data.owner ?? {}).some(isSet);

// Every field is optional: send only what you want to change.
// shopId, ownerId and any other field not listed here are dropped.
export const updateShopSchema = z
  .object({
    name: requiredName('Shop name', 2, 100),
    phone,
    businessType: clearable(
      z.enum(BUSINESS_TYPES, {
        message: 'Business type must be one of: ' + BUSINESS_TYPES.join(', '),
      }),
      cleanBusinessType
    ),
    address,
    owner,
  })
  .refine(hasChanges, { message: 'Send at least one field to update', path: ['body'] });
