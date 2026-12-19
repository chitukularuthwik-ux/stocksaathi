import { ApiError } from '../utils/ApiError.js';

// Limits a route to certain roles. Use it after requireAuth, for example:
//   router.patch('/', requireAuth, requireRole('owner'), handler)
export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new ApiError(403, 'You do not have permission to do this'));
  }
  next();
};
