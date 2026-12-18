import dotenv from 'dotenv';

dotenv.config({ quiet: true });

// The secret that signs login tokens. Anyone who knows it can forge a login,
// so refuse to start without a proper one.
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32 || jwtSecret.startsWith('replace-with')) {
  throw new Error('JWT_SECRET is missing or too weak in server/.env (use at least 32 random characters)');
}

export const env = {
  port: Number(process.env.PORT) || 5001,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongoUri: process.env.MONGODB_URI,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
};
