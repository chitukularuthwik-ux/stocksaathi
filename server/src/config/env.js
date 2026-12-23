import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32 || jwtSecret.startsWith('replace-with')) {
  throw new Error('JWT_SECRET is missing or too weak in server/.env (use at least 32 random characters)');
}

const mongoUri = process.env.MONGODB_URI;
if (!mongoUri || !mongoUri.trim()) {
  throw new Error('MONGODB_URI is missing in server/.env');
}

const clientUrlRaw = process.env.CLIENT_URL || 'http://localhost:5173';
const clientOrigins = clientUrlRaw
  .split(',')
  .map((item) => item.trim().replace(/\/+$/, ''))
  .filter(Boolean);

if (nodeEnv === 'production') {
  const hasInsecureOrigin = clientOrigins.some(
    (origin) => origin === '*' || !origin.startsWith('https://')
  );
  if (hasInsecureOrigin) {
    throw new Error('CLIENT_URL must use explicit https:// origins in production');
  }
}

export const env = {
  port: Number(process.env.PORT) || 5001,
  nodeEnv,
  clientUrl: clientOrigins[0],
  clientOrigins,
  mongoUri: mongoUri.trim(),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || (nodeEnv === 'production' ? '1d' : '7d'),
  mlServiceUrl: (process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000').trim().replace(/\/+$/, ''),
  mlTimeoutMs: Number(process.env.ML_TIMEOUT_MS) || 15000,
  mlApiKey: (process.env.ML_API_KEY || '').trim(),
};
