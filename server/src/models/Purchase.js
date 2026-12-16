import mongoose from 'mongoose';
import { roundMoney, roundQty } from '../utils/numbers.js';

const { Schema } = mongoose;

export const PURCHASE_STATUSES = ['received', 'cancelled'];

// Trims the invoice number. A blank form field becomes "not set" (undefined)
// instead of "", so the unique index below ignores it.
const cleanInvoice = (value) => {
  if (typeof value !== 'string') return value;
  const cleaned = value.trim().toUpperCase();
  return cleaned === '' ? undefined : cleaned;
};

// One line of a purchase: this much of one product, at this cost per unit.
// Each line becomes one Batch when the purchase is saved.
const purchaseItemSchema = new Schema(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Product is required'],
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [0.001, 'Quantity must be more than zero'],
      set: roundQty,
    },
    costPrice: {
      type: Number,
      required: [true, 'Cost price is required'],
      min: [0, 'Cost price cannot be negative'],
      set: roundMoney,
    },
    batchNumber: {
      type: String,
      trim: true,
      maxlength: [40, 'Batch number must be at most 40 characters'],
    },
    expiryDate: { type: Date },
  },
  { _id: false }
);

const purchaseSchema = new Schema(
  {
    shopId: {
      type: Schema.Types.ObjectId,
      ref: 'Shop',
      required: [true, 'Shop is required'],
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: [true, 'Supplier is required'],
    },
    // The supplier's bill number, if there is one.
    invoiceNumber: {
      type: String,
      set: cleanInvoice,
      maxlength: [40, 'Invoice number must be at most 40 characters'],
    },
    purchaseDate: { type: Date, default: Date.now },
    items: {
      type: [purchaseItemSchema],
      validate: {
        validator: (items) => items.length >= 1 && items.length <= 200,
        message: 'A purchase needs between 1 and 200 items',
      },
    },
    // Worked out from the items automatically (see the hook below).
    totalAmount: { type: Number, default: 0, min: [0, 'Total cannot be negative'] },
    status: {
      type: String,
      enum: { values: PURCHASE_STATUSES, message: '{VALUE} is not a valid status' },
      default: 'received',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, 'Notes must be at most 500 characters'],
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Created by is required'],
    },
  },
  { timestamps: true }
);

// Before validating, recalculate the total from the items so it can never
// disagree with them.
purchaseSchema.pre('validate', function () {
  const sum = this.items.reduce(
    (total, item) => total + (item.quantity || 0) * (item.costPrice || 0),
    0
  );
  this.totalAmount = roundMoney(sum);
});

// Recent purchases for a shop.
purchaseSchema.index({ shopId: 1, purchaseDate: -1 });

// Recent purchases from one supplier.
purchaseSchema.index({ shopId: 1, supplierId: 1, purchaseDate: -1 });

// The same supplier bill cannot be entered twice (cancelled purchases do not count).
purchaseSchema.index(
  { shopId: 1, supplierId: 1, invoiceNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { invoiceNumber: { $type: 'string' }, status: 'received' },
  }
);

export default mongoose.model('Purchase', purchaseSchema);
