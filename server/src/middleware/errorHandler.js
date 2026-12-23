import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export const notFound = (req, res) => {
  res.status(404).json({
    message: 'Route not found',
  });
};

// Turns every kind of error into the same simple shape: { status, message, errors }.
const normalizeError = (err) => {
  // An error we threw on purpose.
  if (err instanceof ApiError) {
    return { status: err.status, message: err.message, errors: err.errors };
  }

  // Mongoose: data failed the rules in a model.
  if (err.name === 'ValidationError' && err.errors) {
    return {
      status: 400,
      message: 'Validation failed',
      errors: Object.values(err.errors).map((e) => ({ field: e.path, message: e.message })),
    };
  }

  // Mongoose: a value of the wrong kind, such as a broken id in the URL.
  if (err.name === 'CastError') {
    return { status: 400, message: `Invalid value for ${err.path}` };
  }

  // MongoDB: a unique rule was broken, such as a duplicate email.
  if (err.code === 11000) {
    const field =
      Object.keys(err.keyPattern || {})
        .filter((key) => key !== 'shopId')
        .pop() || 'value';
    return { status: 409, message: `A record with this ${field} already exists` };
  }

  // Login tokens.
  if (err.name === 'TokenExpiredError') {
    return { status: 401, message: 'Your session has expired. Please log in again.' };
  }
  if (err.name === 'JsonWebTokenError' || err.name === 'NotBeforeError') {
    return { status: 401, message: 'Invalid token. Please log in again.' };
  }

  // The request body was not valid JSON, or was too big.
  if (err.type === 'entity.parse.failed') {
    return { status: 400, message: 'Request body is not valid JSON' };
  }
  if (err.type === 'entity.too.large') {
    return { status: 413, message: 'Request body is too large' };
  }

  return { status: err.status || err.statusCode || 500, message: err.message };
};

export const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  const { status, message, errors } = normalizeError(err);
  if (status >= 500) console.error(err);

  const hideDetails = status >= 500 && env.nodeEnv === 'production';
  res.status(status).json({
    message: hideDetails ? 'Something went wrong' : message,
    ...(errors && { errors }),
  });
};
