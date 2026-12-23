import Batch from '../models/Batch.js';
import Notification from '../models/Notification.js';
import Product from '../models/Product.js';

const LOW_STOCK_TYPES = ['low_stock'];
const EXPIRY_TYPES = ['expiring_soon', 'expired'];
const DAY_MS = 24 * 60 * 60 * 1000;

export const getTodayIST = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

const toUtcDayMs = (dateStr) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

export const daysUntilExpiryIST = (expiryDate, todayIST = getTodayIST()) => {
  if (!expiryDate) return null;
  const expiryIST = getTodayIST(new Date(expiryDate));
  return Math.round((toUtcDayMs(expiryIST) - toUtcDayMs(todayIST)) / DAY_MS);
};

export const classifyExpiryWindow = (daysLeft) => {
  if (daysLeft === null || daysLeft === undefined) return null;
  if (daysLeft < 0) return 'expired';
  if (daysLeft <= 3) return '3d';
  if (daysLeft <= 7) return '7d';
  return null;
};

const formatLowStockMessage = (product) => {
  const qty = Math.max(0, Number(product.stockQuantity ?? 0));
  const reorder = Number(product.reorderLevel ?? 0);
  const unit = product.unit || 'pcs';
  if (qty <= 0) {
    return `0 ${unit} remaining (reorder level: ${reorder} ${unit}). Restock immediately to avoid missed sales.`.slice(0, 300);
  }
  return `${qty} ${unit} remaining, at or below the reorder level of ${reorder} ${unit}.`.slice(0, 300);
};

const formatExpiryMessage = (productName, batch, daysLeft, window) => {
  const unit = batch.productId?.unit || 'pcs';
  const qty = Number(batch.quantityRemaining ?? 0);
  const batchLabel = batch.batchNumber ? `batch ${batch.batchNumber}` : 'batch';

  if (window === 'expired') {
    const overdue = Math.abs(daysLeft);
    return `${productName} (${batchLabel}, ${qty} ${unit}) expired ${overdue} ${overdue === 1 ? 'day' : 'days'} ago. Blocked from normal sales — remove immediately.`.slice(0, 300);
  }
  if (daysLeft === 0) {
    return `${productName} (${batchLabel}, ${qty} ${unit}) expires today. Prioritize FEFO sale or inspect before closing.`.slice(0, 300);
  }
  return `${productName} (${batchLabel}, ${qty} ${unit}) expires in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}. Prioritize selling this batch first.`.slice(0, 300);
};

export const buildNotificationSummary = (notifications) => {
  let unread = 0;
  let active = 0;
  let critical = 0;
  let warning = 0;
  let resolved = 0;
  let lowStock = 0;
  let expiring7d = 0;
  let expiring3d = 0;
  let expired = 0;

  for (const note of notifications) {
    if (!note.isRead) unread += 1;
    if (note.status === 'resolved') {
      resolved += 1;
      continue;
    }
    active += 1;
    const isCritical =
      note.severity === 'critical' ||
      note.type === 'expired' ||
      note.type === 'out_of_stock';
    if (isCritical) critical += 1;
    else warning += 1;

    if (note.type === 'expired') expired += 1;
    else if (note.type === 'expiring_soon') {
      if (note.severity === 'critical' || String(note.dedupeKey || '').endsWith(':3d')) {
        expiring3d += 1;
      } else {
        expiring7d += 1;
      }
    } else if (note.type === 'low_stock' || note.type === 'out_of_stock') {
      lowStock += 1;
    }
  }

  return {
    total: notifications.length,
    unread,
    active,
    critical,
    warning,
    resolved,
    lowStock,
    expiring7d,
    expiring3d,
    expired,
  };
};

export const listShopNotifications = async (shopId, filters = {}) => {
  const query = { shopId };
  if (filters.status && filters.status !== 'all') query.status = filters.status;
  if (typeof filters.isRead === 'boolean') query.isRead = filters.isRead;
  if (filters.type) query.type = filters.type;

  const limit = Math.min(200, Math.max(1, Number(filters.limit) || 100));

  const [notifications, allForSummary] = await Promise.all([
    Notification.find(query)
      .populate('productId', 'name sku unit stockQuantity reorderLevel isActive')
      .populate('batchId', 'batchNumber expiryDate quantityRemaining')
      .sort({ status: 1, updatedAt: -1, createdAt: -1 })
      .limit(limit)
      .lean(),
    Notification.find({ shopId })
      .select('isRead status severity type dedupeKey')
      .lean(),
  ]);

  return {
    notifications,
    summary: buildNotificationSummary(allForSummary),
  };
};

export const syncLowStockAlertsForShop = async (shopId, { includeList = true } = {}) => {
  const [products, activeAlerts] = await Promise.all([
    Product.find({ shopId }).lean(),
    Notification.find({
      shopId,
      status: 'active',
      type: { $in: LOW_STOCK_TYPES },
    }),
  ]);

  const activeByProduct = new Map();
  for (const note of activeAlerts) {
    if (note.productId) activeByProduct.set(String(note.productId), note);
  }

  let created = 0;
  let updated = 0;
  let resolved = 0;
  let unchanged = 0;
  const now = new Date();

  for (const product of products) {
    const productId = String(product._id);
    const existing = activeByProduct.get(productId);
    const qty = Math.max(0, Number(product.stockQuantity ?? 0));
    const reorder = Number(product.reorderLevel ?? 0);
    const isActive = product.isActive !== false;

    const needsAlert =
      isActive &&
      qty <= reorder &&
      (reorder > 0 || qty === 0);

    if (!needsAlert) {
      if (existing) {
        existing.status = 'resolved';
        existing.resolvedAt = now;
        existing.dedupeKey = `low_stock:${productId}:resolved:${now.getTime()}-${existing._id}`;
        existing.message = isActive
          ? `Stock replenished to ${qty} ${product.unit || 'pcs'} (above reorder level of ${reorder} ${product.unit || 'pcs'}).`.slice(0, 300)
          : `${product.name} is inactive, so this alert was resolved.`.slice(0, 300);
        await existing.save();
        resolved += 1;
      }
      continue;
    }

    const severity = qty <= 0 ? 'critical' : 'warning';
    const message = formatLowStockMessage(product);
    const dedupeKey = `low_stock:${productId}:active`;

    if (!existing) {
      try {
        await Notification.create({
          shopId,
          productId: product._id,
          type: 'low_stock',
          severity,
          status: 'active',
          dedupeKey,
          message,
          isRead: false,
        });
        created += 1;
      } catch (err) {
        if (err && err.code === 11000) unchanged += 1;
        else throw err;
      }
      continue;
    }

    const changed = existing.severity !== severity || existing.message !== message;
    if (changed) {
      existing.severity = severity;
      existing.message = message;
      await existing.save();
      updated += 1;
    } else {
      unchanged += 1;
    }
  }

  if (!includeList) {
    return { created, updated, resolved, unchanged };
  }
  const { notifications, summary } = await listShopNotifications(shopId, { limit: 100 });
  return { created, updated, resolved, unchanged, notifications, summary };
};

export const syncExpiryAlertsForShop = async (shopId, now = new Date()) => {
  const todayIST = getTodayIST(now);
  const [batches, activeAlerts] = await Promise.all([
    Batch.find({
      shopId,
      expiryDate: { $ne: null },
    })
      .populate('productId', 'name sku unit isActive')
      .lean(),
    Notification.find({
      shopId,
      status: 'active',
      type: { $in: EXPIRY_TYPES },
    }),
  ]);

  const activeByBatch = new Map();
  for (const note of activeAlerts) {
    if (!note.batchId) continue;
    const key = String(note.batchId);
    const list = activeByBatch.get(key) || [];
    list.push(note);
    activeByBatch.set(key, list);
  }

  let created = 0;
  let updated = 0;
  let resolved = 0;
  let unchanged = 0;

  for (const batch of batches) {
    const batchId = String(batch._id);
    const existingList = activeByBatch.get(batchId) || [];
    activeByBatch.delete(batchId);

    const product = batch.productId;
    const productName = product?.name || 'Product';
    const qty = Number(batch.quantityRemaining ?? 0);
    const daysLeft = daysUntilExpiryIST(batch.expiryDate, todayIST);
    const window = qty > 0 && product ? classifyExpiryWindow(daysLeft) : null;

    if (!window) {
      for (const note of existingList) {
        note.status = 'resolved';
        note.resolvedAt = now;
        note.dedupeKey = `${note.type}:${batchId}:resolved:${now.getTime()}-${note._id}`;
        note.message =
          qty <= 0
            ? `Batch ${batch.batchNumber || batchId.slice(-6)} has no remaining stock.`.slice(0, 300)
            : `Batch ${batch.batchNumber || batchId.slice(-6)} expiry date is now more than 7 days away.`.slice(0, 300);
        await note.save();
        resolved += 1;
      }
      continue;
    }

    const type = window === 'expired' ? 'expired' : 'expiring_soon';
    const severity = window === '7d' ? 'warning' : 'critical';
    const dedupeKey =
      window === 'expired'
        ? `expired:${batchId}`
        : `expiring_soon:${batchId}:${window}`;
    const message = formatExpiryMessage(productName, batch, daysLeft, window);

    let matching = null;
    for (const note of existingList) {
      if (note.dedupeKey === dedupeKey) {
        matching = note;
      } else {
        note.status = 'resolved';
        note.resolvedAt = now;
        note.dedupeKey = `${note.type}:${batchId}:superseded:${now.getTime()}-${note._id}`;
        note.message =
          window === 'expired'
            ? 'Superseded by expired batch alert.'
            : `Superseded by ${window === '3d' ? '3-day' : '7-day'} expiry alert.`;
        await note.save();
        resolved += 1;
      }
    }

    if (matching) {
      if (matching.message !== message || matching.severity !== severity) {
        matching.message = message;
        matching.severity = severity;
        await matching.save();
        updated += 1;
      } else {
        unchanged += 1;
      }
      continue;
    }

    try {
      await Notification.create({
        shopId,
        productId: product._id,
        batchId: batch._id,
        type,
        severity,
        status: 'active',
        dedupeKey,
        message,
        isRead: false,
      });
      created += 1;
    } catch (err) {
      if (err && err.code === 11000) unchanged += 1;
      else throw err;
    }
  }

  for (const orphanList of activeByBatch.values()) {
    for (const note of orphanList) {
      note.status = 'resolved';
      note.resolvedAt = now;
      note.dedupeKey = `${note.type}:${String(note.batchId)}:resolved:${now.getTime()}-${note._id}`;
      note.message = 'Batch is no longer present in active inventory.';
      await note.save();
      resolved += 1;
    }
  }

  return { created, updated, resolved, unchanged };
};

export const syncAllAlertsForShop = async (shopId, now = new Date()) => {
  const [lowRes, expRes] = await Promise.all([
    syncLowStockAlertsForShop(shopId, { includeList: false }),
    syncExpiryAlertsForShop(shopId, now),
  ]);

  const { notifications, summary } = await listShopNotifications(shopId, { limit: 100 });
  return {
    created: lowRes.created + expRes.created,
    updated: lowRes.updated + expRes.updated,
    resolved: lowRes.resolved + expRes.resolved,
    unchanged: lowRes.unchanged + expRes.unchanged,
    notifications,
    summary,
  };
};
