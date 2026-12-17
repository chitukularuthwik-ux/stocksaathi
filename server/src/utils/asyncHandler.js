// Wraps a route handler so that any error it throws (or rejects with) is passed
// to the error handler instead of crashing the request.
export const asyncHandler = (handler) => async (req, res, next) => {
  try {
    await handler(req, res, next);
  } catch (error) {
    next(error);
  }
};
