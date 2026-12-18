import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyToken } from '../utils/token.js';

// Protects a route. The request must carry the header
//   Authorization: Bearer <token>
// When the token is good, this sets:
//   req.user   - the logged-in user
//   req.shopId - that user's shop. Every query for shop data must use this
//                value, never a shopId sent by the client.
export const requireAuth = asyncHandler(async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    throw new ApiError(401, 'Please log in to continue');
  }

  // Throws if the token is fake, changed or expired (the error handler makes it a 401).
  const { sub } = verifyToken(token);

  // Look the user up every time, so a deactivated account stops working at once.
  const user = await User.findById(sub);
  if (!user || !user.isActive) {
    throw new ApiError(401, 'Your account is no longer available. Please log in again.');
  }

  req.user = user;
  req.shopId = user.shopId;
  next();
});
