import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  listShopNotifications,
  syncAllAlertsForShop,
} from '../services/notificationService.js';

export const getNotifications = asyncHandler(async (req, res) => {
  if (req.query.sync !== 'false') {
    await syncAllAlertsForShop(req.shopId);
  }

  const isRead =
    req.query.isRead === 'true'
      ? true
      : req.query.isRead === 'false'
        ? false
        : undefined;

  const data = await listShopNotifications(req.shopId, {
    status: req.query.status,
    type: req.query.type,
    isRead,
    limit: req.query.limit,
  });

  res.json(data);
});

export const syncNotifications = asyncHandler(async (req, res) => {
  const result = await syncAllAlertsForShop(req.shopId);
  res.json(result);
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(400, 'Invalid notification ID');
  }

  const notification = await Notification.findOneAndUpdate(
    { _id: id, shopId: req.shopId },
    { $set: { isRead: true, readAt: new Date() } },
    { new: true }
  )
    .populate('productId', 'name sku unit stockQuantity reorderLevel isActive')
    .populate('batchId', 'batchNumber expiryDate quantityRemaining');

  if (!notification) {
    throw new ApiError(404, 'Notification not found');
  }

  res.json({ notification });
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const result = await Notification.updateMany(
    { shopId: req.shopId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );

  res.json({ updatedCount: result.modifiedCount ?? 0 });
});

export const listNotifications = getNotifications;
