import { ApiError } from '../utils/ApiError.js';

// Checks the query string (the part of the URL after the "?") against a zod
// schema. On success the cleaned values are placed in req.validatedQuery. On
// failure the request stops with a 400 and one message per field.
export const validateQuery = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.query ?? {});

  if (!result.success) {
    const seen = new Set();
    const errors = [];
    for (const issue of result.error.issues) {
      const field = issue.path.join('.');
      if (seen.has(field)) continue;
      seen.add(field);
      errors.push({ field, message: issue.message });
    }
    return next(new ApiError(400, 'Validation failed', errors));
  }

  req.validatedQuery = result.data;
  next();
};
