import { Router } from 'express';
import { isDBConnected } from '../config/db.js';
import authRoutes from './authRoutes.js';
import productRoutes from './productRoutes.js';
import shopRoutes from './shopRoutes.js';
import supplierRoutes from './supplierRoutes.js';
import saleRoutes from './saleRoutes.js';
import purchaseRoutes from './purchaseRoutes.js';
import forecastRoutes, { forecastApiRouter } from './forecastRoutes.js';
import notificationRoutes from './notificationRoutes.js';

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
router.use('/shop', shopRoutes);
router.use('/products', productRoutes);
router.use('/suppliers', supplierRoutes);
router.use('/sales', saleRoutes);
router.use('/purchases', purchaseRoutes);
router.use('/forecast', forecastApiRouter);
router.use('/forecasts', forecastRoutes);
router.use('/notifications', notificationRoutes);

export default router;
