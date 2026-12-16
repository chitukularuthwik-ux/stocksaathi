import mongoose from 'mongoose';
import { roundMoney, roundQty } from '../utils/numbers.js';

const { Schema } = mongoose;

const batchSchema = new Schema(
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
    // Empty for opening stock that was not bought through a Purchase.
    purchaseId: { type: Schema.Types.ObjectId, ref: 'Purchase' },
    // The supplier's own lot or batch code printed on the pack.
    batchNumber: {
      type: String,
      trim: true,
      maxlength: [40, 'Batch number must be at most 40 characters'],
    },
    quantityReceived: {
      type: Number,
      required: [true, 'Quantity received is required'],
      min: [0.001, 'Quantity received must be more than zero'],
      set: roundQty,
    },
    // Starts equal to quantityReceived and goes down as items are sold.
    quantityRemaining: {
      type: Number,
      default: function () {
        return this.quantityReceived;
      },
      min: [0, 'Remaining quantity cannot be negative'],
      set: roundQty,
      validate: {
        validator: function (value) {
          return value <= this.quantityReceived;
        },
        message: 'Remaining quantity cannot be more than the quantity received',
      },
    },
    // Cost of one unit in this batch, in rupees. Used to work out profit.
    costPrice: {
      type: Number,
      required: [true, 'Cost price is required'],
      min: [0, 'Cost price cannot be negative'],
      set: roundMoney,
    },
    // Optional: products that never expire have no expiry date.
    expiryDate: {
      type: Date,
      validate: {
        validator: function (value) {
          if (!value || !this.receivedAt) return true;
          const receivedDay = new Date(this.receivedAt);
          receivedDay.setUTCHours(0, 0, 0, 0);
          return value >= receivedDay;
        },
        message: 'Expiry date cannot be before the received date',
      },
    },
    receivedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// Selling earliest-expiry-first: batches of one product that still have stock,
// ordered by expiry date (oldest received first when dates are equal).
batchSchema.index(
  { shopId: 1, productId: 1, expiryDate: 1, receivedAt: 1 },
  { partialFilterExpression: { quantityRemaining: { $gt: 0 } } }
);

// "Expiring soon" and "expired" alerts across the whole shop.
batchSchema.index(
  { shopId: 1, expiryDate: 1 },
  { partialFilterExpression: { quantityRemaining: { $gt: 0 } } }
);

// Find the batches a purchase created (needed to cancel a purchase).
batchSchema.index(
  { shopId: 1, purchaseId: 1 },
  { partialFilterExpression: { purchaseId: { $exists: true } } }
);

export default mongoose.model('Batch', batchSchema);
