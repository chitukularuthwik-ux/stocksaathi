import mongoose from 'mongoose';

const { Schema } = mongoose;

export const NOTIFICATION_TYPES = ['low_stock', 'expiring_soon', 'expired', 'reorder_suggestion'];
export const NOTIFICATION_SEVERITIES = ['info', 'warning', 'critical'];

// Alerts are only reminders, so old ones are deleted automatically.
// This also keeps the free 512 MB database small.
const NOTIFICATION_KEEP_SECONDS = 60 * 60 * 24 * 30; // 30 days

const notificationSchema = new Schema(
  {
    shopId: {
      type: Schema.Types.ObjectId,
      ref: 'Shop',
      required: [true, 'Shop is required'],
    },
    type: {
      type: String,
      required: [true, 'Notification type is required'],
      enum: { values: NOTIFICATION_TYPES, message: '{VALUE} is not a valid notification type' },
    },
    severity: {
      type: String,
      enum: { values: NOTIFICATION_SEVERITIES, message: '{VALUE} is not a valid severity' },
      default: 'warning',
    },
    // Every current alert type is about a product.
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Product is required'],
    },
    // Expiry alerts are about one specific batch.
    batchId: {
      type: Schema.Types.ObjectId,
      ref: 'Batch',
      required: [
        function () {
          return this.type === 'expiring_soon' || this.type === 'expired';
        },
        'Batch is required for expiry alerts',
      ],
    },
    message: {
      type: String,
      required: [true, 'Message is required'],
      trim: true,
      maxlength: [300, 'Message must be at most 300 characters'],
    },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    status: {
      type: String,
      enum: { values: ['active', 'resolved'], message: '{VALUE} is not a valid alert status' },
      default: 'active',
    },
    resolvedAt: { type: Date, default: null },
    // Stops the same alert being created twice. The alert code builds it, for
    // example "low_stock:<productId>:2026-12-16" (one a day) or
    // "expiring_soon:<batchId>" (once per batch).
    dedupeKey: {
      type: String,
      required: [true, 'Dedupe key is required'],
      trim: true,
      maxlength: [120, 'Dedupe key must be at most 120 characters'],
    },
  },
  { timestamps: true }
);

// The same alert cannot be created twice for a shop.
notificationSchema.index({ shopId: 1, dedupeKey: 1 }, { unique: true });

// The notification bell: a shop's unread alerts, newest first.
notificationSchema.index({ shopId: 1, isRead: 1, createdAt: -1 });

// Delete alerts 30 days after they were created. MongoDB only allows this
// kind of automatic deletion on a single-field index.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: NOTIFICATION_KEEP_SECONDS });

export default mongoose.model('Notification', notificationSchema);
