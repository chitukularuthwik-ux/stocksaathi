import { rateLimit } from 'express-rate-limit';
import { ApiError } from '../utils/ApiError.js';

// Sends the "too many requests" answer through our normal error handler.
const tooManyRequests = (message) => (req, res, next) => next(new ApiError(429, message));

// Slows down password guessing: at most 10 failed logins per 15 minutes from one
// address. Successful logins are not counted, so normal use is never blocked.
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests('Too many login attempts. Please try again in 15 minutes.'),
});

// Stops accounts being created in bulk: at most 20 new accounts per hour from
// one address. Failed attempts (like a duplicate email) are not counted.
export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  skipFailedRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests('Too many accounts created from this address. Please try again later.'),
});
