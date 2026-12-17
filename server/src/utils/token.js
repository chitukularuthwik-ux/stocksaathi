import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

// A login token proves who the user is. It holds only the user's id ("sub") and
// is signed with JWT_SECRET, so it cannot be changed without us noticing.
export const signToken = (user) =>
  jwt.sign({ sub: user._id.toString() }, env.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: env.jwtExpiresIn,
  });

// Throws if the token is fake, changed or expired. The error handler turns
// that into a 401 response.
export const verifyToken = (token) =>
  jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
