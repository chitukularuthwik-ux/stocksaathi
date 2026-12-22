import Product from '../models/Product.js';
import Notification from '../models/Notification.js';

const ACTIVE_KEY = (productId) => `low_stock:${productId}:active`;
const RESOLVED_KEY = (productId, ts) => `low_stock:${productId}:resolved:${ts}`;
const WHOLE_UNITS = new Set(['pcs', 'pack', 'dozen', 'box']);

function formatQty(value, unit) {
  const safe = Math.max(0, Number(value) || 0);
  const rounded = WHOLE_UNITS.has(unit) ? Math.round(safe) : Math.round(safe * 1000) / 1000;
  return `${rounded} ${unit || 'pcs'}`;
}

function truncateMessage(text) {
  const s = String(text || '').trim();
  return s.length > 300 ? `${s.slice(0, 297)}...` : s;
}

export function evaluateProductStock(product) {
  const stock = Number(product.stockQuantity) || 0;
  const reorder = Number(product.reorderLevel) || 0;
  const unit = product.unit || 'pcs';
  const name = product.name || 'Product';

  if (!product.isActive) {
    return {
      needsAlert: false,
      resolvedMessage: truncateMessage(`${name} is inactive, so this alert was resolved.`),
    };
  }

  if (stock > reorder || (reorder <= 0 && stock > 0)) {
    return {
      needsAlert: false,
      resolvedMessage: truncateMessage(
        `Stock replenished to ${formatQty(stock, unit)} (above reorder level of ${formatQty(reorder, unit)}).`
      ),
    };
  }

  const isOut = stock <= 0;
  return {
    needsAlert: true,
    severity: isOut ? 'critical' : 'warning',
    message: truncateMessage(
      isOut
        ? `0 ${unit} remaining (reorder level: ${formatQty(reorder, unit)}). Restock immediately to avoid missed sales.`
        : `${formatQty(stock, unit)} remaining, at or below the reorder level of ${formatQty(reorder, unit)}.`
    ),
  };
}

export async function buildNotificationSummary(shopId) {
  const docs = await Notification.find({ shopId }).select('status severity type isRead').lean();
  let unread = 0;
  let active = 0;
  let critical = 0;
  let warning = 0;
  let resolved = 0;

  for (const doc of docs) {
    if (!doc.isRead) unread += 1;
    const status = doc.status || (doc.resolvedAt ? 'resolved' : 'active');
    if (status === 'resolved') {
      resolved += 1;
    } else {
      active += 1;
      if (doc.severity === 'critical') critical += 1;
      else warning += 1;
    }
  }

  return { total: docs.length, unread, active, critical, warning, resolved };
}

export async function listShopNotifications(shopId, { status, isRead, type, limit = 100 } = {}) {
  const query = { shopId };
  if (status === 'active') {
    query.$or = [{ status: 'active' }, { status: { $exists: false } }];
  } else if (status === 'resolved') {
    query.status = 'resolved';
  }
  if (typeof isRead === 'boolean') {
    query.isRead = isRead;
  }
  if (type) {
    query.type = type;
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 100);
  const notifications = await Notification.find(query)
    .populate('productId', 'name sku unit stockQuantity reorderLevel isActive')
    .sort({ updatedAt: -1, createdAt: -1 })
    .limit(safeLimit)
    .lean();

  const normalized = notifications.map((n) => ({
    ...n,
    status: n.status || (n.resolvedAt ? 'resolved' : 'active'),
  }));
  const summary = await buildNotificationSummary(shopId);
  return { notifications: normalized, summary };
}

export async function syncLowStockAlertsForShop(shopId) {
  const products = await Product.find({ shopId })
    .select('_id name sku unit stockQuantity reorderLevel isActive')
    .lean();

  const existingActive = await Notification.find({
    shopId,
    type: 'low_stock',
    $or: [{ status: 'active' }, { status: { $exists: false } }],
  });

  const activeByProduct = new Map();
  for (const note of existingActive) {
    const pid = String(note.productId);
    if (!activeByProduct.has(pid)) {
      activeByProduct.set(pid, note);
    }
  }

  let created = 0;
  let updated = 0;
  let resolved = 0;
  let unchanged = 0;
  const now = new Date();

  for (const product of products) {
    const pid = String(product._id);
    const existing = activeByProduct.get(pid);
    const evalResult = evaluateProductStock(product);

    if (!evalResult.needsAlert) {
      if (existing) {
        existing.status = 'resolved';
        existing.severity = 'info';
        existing.resolvedAt = now;
        existing.dedupeKey = RESOLVED_KEY(pid, now.getTime());
        existing.message = evalResult.resolvedMessage;
        await existing.save();
        resolved += 1;
      }
      continue;
    }

    if (!existing) {
      try {
        await Notification.create({
          shopId,
          type: 'low_stock',
          severity: evalResult.severity,
          productId: product._id,
          message: evalResult.message,
          isRead: false,
          status: 'active',
          resolvedAt: null,
          dedupeKey: ACTIVE_KEY(pid),
        });
        created += 1;
      } catch (err) {
        if (err && err.code === 11000) {
          unchanged += 1;
        } else {
          throw err;
        }
      }
      continue;
    }

    const escalated = existing.severity === 'warning' && evalResult.severity === 'critical';
    const changed =
      existing.severity !== evalResult.severity ||
      existing.message !== evalResult.message ||
      existing.dedupeKey !== ACTIVE_KEY(pid);

    if (changed) {
      existing.severity = evalResult.severity;
      existing.message = evalResult.message;
      existing.status = 'active';
      existing.dedupeKey = ACTIVE_KEY(pid);
      if (escalated) {
        existing.isRead = false;
        existing.readAt = null;
      }
      await existing.save();
      updated += 1;
    } else {
      unchanged += 1;
    }
  }

  const listResult = await listShopNotifications(shopId, { limit: 100 });
  return {
    created,
    updated,
    resolved,
    unchanged,
    ...listResult,
  };
}
