import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import {
  listShopNotifications,
  syncLowStockAlertsForShop,
} from '../services/notificationService.js';

export async function getNotifications(req, res, next) {
  try {
    const { status, isRead, type, limit, sync } = req.query;
    const parsedIsRead =
      isRead === 'true' ? true : isRead === 'false' ? false : undefined;

    if (sync !== 'false') {
      await syncLowStockAlertsForShop(req.shopId);
    }

    const result = await listShopNotifications(req.shopId, {
      status: status === 'active' || status === 'resolved' ? status : undefined,
      isRead: parsedIsRead,
      type: typeof type === 'string' && type.trim() ? type.trim() : undefined,
      limit,
    });
    res.json({ status: 'ok', ...result });
  } catch (err) {
    next(err);
  }
}

export async function syncNotifications(req, res, next) {
  try {
    const result = await syncLowStockAlertsForShop(req.shopId);
    res.json({ status: 'ok', ...result });
  } catch (err) {
    next(err);
  }
}

export async function markNotificationRead(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid notification ID' });
    }

    const updated = await Notification.findOneAndUpdate(
      { _id: id, shopId: req.shopId },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    )
      .populate('productId', 'name sku unit stockQuantity reorderLevel isActive')
      .lean();

    if (!updated) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    res.json({
      status: 'ok',
      notification: {
        ...updated,
        status: updated.status || (updated.resolvedAt ? 'resolved' : 'active'),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function markAllNotificationsRead(req, res, next) {
  try {
    const result = await Notification.updateMany(
      { shopId: req.shopId, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    res.json({ status: 'ok', updatedCount: result.modifiedCount ?? 0 });
  } catch (err) {
    next(err);
  }
}
