import { z } from 'zod';

// A missing or null field is treated like an empty one, so it gets the same
// friendly "is required" message.
const field = (schema) => z.preprocess((value) => (value == null ? '' : value), schema);

const email = field(
  z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Email is required')
    .email('Enter a valid email address')
    .max(254, 'Email must be at most 254 characters')
);

export const registerSchema = z.object({
  name: field(
    z
      .string()
      .trim()
      .min(1, 'Name is required')
      .min(2, 'Name must be at least 2 characters')
      .max(80, 'Name must be at most 80 characters')
  ),
  email,
  password: field(
    z
      .string()
      .min(1, 'Password is required')
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Za-z]/, 'Password must contain at least one letter')
      .regex(/\d/, 'Password must contain at least one number')
      // bcrypt only uses the first 72 bytes, so longer passwords are refused.
      .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password is too long (maximum 72 bytes)')
  ),
  shopName: field(
    z
      .string()
      .trim()
      .min(1, 'Shop name is required')
      .min(2, 'Shop name must be at least 2 characters')
      .max(100, 'Shop name must be at most 100 characters')
  ),
});

// Login only checks that something was sent. The strength rules apply when the
// password is created, and the real check is comparing it with the stored hash.
export const loginSchema = z.object({
  email,
  password: field(z.string().min(1, 'Password is required').max(200, 'Password is too long')),
});
