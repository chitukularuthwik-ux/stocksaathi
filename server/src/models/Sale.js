import mongoose from 'mongoose';
import { roundMoney, roundQty } from '../utils/numbers.js';
import { UNITS } from './Product.js';

const { Schema } = mongoose;

export const PAYMENT_METHODS = ['cash', 'upi', 'card'];
export const SALE_STATUSES = ['completed', 'cancelled'];

// Which batch the stock came from, and how much of it.
// Kept so a cancelled sale can put the stock back where it came from.
const allocationSchema = new Schema(
  {
    batchId: {
      type: Schema.Types.ObjectId,
      ref: 'Batch',
      required: [true, 'Batch is required'],
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [0.001, 'Quantity must be more than zero'],
      set: roundQty,
    },
  },
  { _id: false }
);

// One line of the bill. Name, unit and prices are copied from the product at
// the moment of sale, so later price changes never rewrite old bills.
const saleItemSchema = new Schema(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Product is required'],
    },
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      maxlength: [120, 'Product name must be at most 120 characters'],
    },
    unit: {
      type: String,
      enum: { values: UNITS, message: '{VALUE} is not a supported unit' },
      default: 'pcs',
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [0.001, 'Quantity must be more than zero'],
      set: roundQty,
    },
    // Selling price of one unit.
    unitPrice: {
      type: Number,
      required: [true, 'Unit price is required'],
      min: [0, 'Unit price cannot be negative'],
      set: roundMoney,
    },
    // What one unit cost the shop (average of the batches used). Used for profit.
    costPrice: {
      type: Number,
      default: 0,
      min: [0, 'Cost price cannot be negative'],
      set: roundMoney,
    },
    // quantity x unitPrice, worked out automatically.
    lineTotal: { type: Number, default: 0, min: [0, 'Line total cannot be negative'] },
    allocations: {
      type: [allocationSchema],
      validate: {
        validator: function (allocations) {
          const total = allocations.reduce((sum, a) => sum + (a.quantity || 0), 0);
          return allocations.length > 0 && roundQty(total) === this.quantity;
        },
        message: 'Batch quantities must add up to the quantity sold',
      },
    },
  },
  { _id: false }
);

const saleSchema = new Schema(
  {
    shopId: {
      type: Schema.Types.ObjectId,
      ref: 'Shop',
      required: [true, 'Shop is required'],
    },
    items: {
      type: [saleItemSchema],
      validate: {
        validator: (items) => items.length >= 1 && items.length <= 200,
        message: 'A sale needs between 1 and 200 items',
      },
    },
    // The next three are worked out from the items (see the hook below).
    subtotal: { type: Number, default: 0, min: [0, 'Subtotal cannot be negative'] },
    // Flat discount on the whole bill, in rupees.
    discount: {
      type: Number,
      default: 0,
      min: [0, 'Discount cannot be negative'],
      set: roundMoney,
      validate: {
        validator: function (value) {
          return value <= this.subtotal;
        },
        message: 'Discount cannot be more than the bill total',
      },
    },
    totalAmount: { type: Number, default: 0, min: [0, 'Total cannot be negative'] },
    // What the sold goods cost the shop, so profit = totalAmount - totalCost.
    totalCost: { type: Number, default: 0, min: [0, 'Total cost cannot be negative'] },
    paymentMethod: {
      type: String,
      enum: { values: PAYMENT_METHODS, message: '{VALUE} is not a valid payment method' },
      default: 'cash',
    },
    soldAt: { type: Date, default: Date.now },
    status: {
      type: String,
      enum: { values: SALE_STATUSES, message: '{VALUE} is not a valid status' },
      default: 'completed',
    },
    cancelledAt: { type: Date },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Created by is required'],
    },
  },
  { timestamps: true }
);

// Before validating, recalculate every total from the items so the numbers
// on a bill can never disagree with its lines.
saleSchema.pre('validate', function () {
  let subtotal = 0;
  let totalCost = 0;
  for (const item of this.items) {
    const quantity = item.quantity || 0;
    item.lineTotal = roundMoney(quantity * (item.unitPrice || 0));
    subtotal += item.lineTotal;
    totalCost += quantity * (item.costPrice || 0);
  }
  this.subtotal = roundMoney(subtotal);
  this.totalCost = roundMoney(totalCost);
  this.totalAmount = Math.max(0, roundMoney(this.subtotal - (this.discount || 0)));
});

// Sales list and daily/monthly reports for a shop.
saleSchema.index({ shopId: 1, soldAt: -1 });

// Sales history of one product (the index covers every line of every bill).
saleSchema.index({ shopId: 1, 'items.productId': 1, soldAt: -1 });

export default mongoose.model('Sale', saleSchema);
