import { env } from '../config/env.js';

export const notFound = (req, res) => {
  res.status(404).json({
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
};

export const errorHandler = (err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);

  const hideDetails = status >= 500 && env.nodeEnv === 'production';
  res.status(status).json({
    message: hideDetails ? 'Something went wrong' : err.message,
  });
};
