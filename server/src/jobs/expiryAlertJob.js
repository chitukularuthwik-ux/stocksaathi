import Shop from '../models/Shop.js';
import { syncExpiryAlertsForShop } from '../services/notificationService.js';

const DEFAULT_INTERVAL_MS = 60 * 60 * 1000;
const MIN_INTERVAL_MS = 10 * 1000;

let timer = null;
let isRunning = false;

export const runExpiryAlertSweep = async () => {
  if (isRunning) return null;
  isRunning = true;
  const totals = { shops: 0, created: 0, updated: 0, resolved: 0, failed: 0 };

  try {
    const shops = await Shop.find({ isActive: { $ne: false } })
      .select('_id')
      .lean();
    totals.shops = shops.length;

    for (const shop of shops) {
      try {
        const res = await syncExpiryAlertsForShop(shop._id);
        totals.created += res.created;
        totals.updated += res.updated;
        totals.resolved += res.resolved;
      } catch (err) {
        totals.failed += 1;
        console.error(
          `Expiry alert job failed for shop ${String(shop._id)}:`,
          err.message
        );
      }
    }
  } finally {
    isRunning = false;
  }

  return totals;
};

export const startExpiryAlertJob = () => {
  if (timer) return;
  const rawInterval = Number(process.env.EXPIRY_CHECK_INTERVAL_MS);
  const intervalMs =
    Number.isFinite(rawInterval) && rawInterval >= MIN_INTERVAL_MS
      ? rawInterval
      : DEFAULT_INTERVAL_MS;

  runExpiryAlertSweep().catch((err) => {
    console.error('Initial expiry alert sweep failed:', err.message);
  });

  timer = setInterval(() => {
    runExpiryAlertSweep().catch((err) => {
      console.error('Scheduled expiry alert sweep failed:', err.message);
    });
  }, intervalMs);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
};

export const stopExpiryAlertJob = () => {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
};
