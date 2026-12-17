import { ApiError } from '../utils/ApiError.js';

// Checks req.body against a zod schema before the controller runs.
// - On success, req.body is replaced by the cleaned data: text is trimmed and
//   any field the schema does not list (like "role") is removed.
// - On failure, the request stops with a 400 and a list of what is wrong,
//   showing one message per field.
export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body ?? {});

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

  req.body = result.data;
  next();
};
