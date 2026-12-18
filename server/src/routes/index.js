import { Router } from 'express';
import { isDBConnected } from '../config/db.js';
import authRoutes from './authRoutes.js';

const router = Router();

router.get('/health', (req, res) => {
  const connected = isDBConnected();

  res.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'error',
    database: connected ? 'connected' : 'disconnected',
    service: 'stocksaathi-server',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);

export default router;
