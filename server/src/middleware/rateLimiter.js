import { rateLimit } from 'express-rate-limit';
import { ApiError } from '../utils/ApiError.js';

const tooManyRequests = (message) => (req, res, next) => next(new ApiError(429, message));

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 200,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests('Too many requests. Please slow down and try again shortly.'),
});

export const syncLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests('Too many sync requests. Please wait a minute before trying again.'),
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests('Too many login attempts. Please try again in 15 minutes.'),
});

export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  skipFailedRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests('Too many accounts created from this address. Please try again later.'),
});
