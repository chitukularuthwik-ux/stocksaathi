import mongoose from 'mongoose';
import { roundMoney, roundQty } from '../utils/numbers.js';

const { Schema } = mongoose;

export const ADJUSTMENT_REASONS = ['damaged', 'expired', 'correction'];

// A record of stock changing for a reason other than a sale or a purchase.
// Records are never edited or deleted: to undo one, add a new adjustment.
const stockAdjustmentSchema = new Schema(
  {
    shopId: {
      type: Schema.Types.ObjectId,
      ref: 'Shop',
      required: [true, 'Shop is required'],
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Product is required'],
    },
    // The batch whose quantity changes. A count that affects several batches
    // is saved as one adjustment per batch.
    batchId: {
      type: Schema.Types.ObjectId,
      ref: 'Batch',
      required: [true, 'Batch is required'],
    },
    // Negative removes stock, positive adds stock.
    quantityChange: {
      type: Number,
      required: [true, 'Quantity change is required'],
      set: roundQty,
      validate: [
        {
          validator: (value) => value !== 0,
          message: 'Quantity change cannot be zero',
        },
        {
          validator: function (value) {
            return !(this.reason === 'damaged' || this.reason === 'expired') || value < 0;
          },
          message: 'Damaged or expired stock must be a reduction',
        },
      ],
    },
    reason: {
      type: String,
      required: [true, 'Reason is required'],
      enum: { values: ADJUSTMENT_REASONS, message: '{VALUE} is not a valid reason' },
    },
    // Cost of one unit, copied from the batch, so the value of wasted stock
    // can be worked out later: |quantityChange| x costPrice.
    costPrice: {
      type: Number,
      default: 0,
      min: [0, 'Cost price cannot be negative'],
      set: roundMoney,
    },
    note: {
      type: String,
      trim: true,
      maxlength: [300, 'Note must be at most 300 characters'],
      required: [
        function () {
          return this.reason === 'correction';
        },
        'Please say why the correction was made',
      ],
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Created by is required'],
    },
  },
  { timestamps: true }
);

// Recent adjustments for a shop (also covers wastage reports by date).
stockAdjustmentSchema.index({ shopId: 1, createdAt: -1 });

// Adjustment history of one product.
stockAdjustmentSchema.index({ shopId: 1, productId: 1, createdAt: -1 });

export default mongoose.model('StockAdjustment', stockAdjustmentSchema);
