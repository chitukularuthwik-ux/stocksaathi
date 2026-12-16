import mongoose from 'mongoose';
import { roundMoney, roundQty } from '../utils/numbers.js';

const { Schema } = mongoose;

export const UNITS = ['pcs', 'kg', 'g', 'l', 'ml', 'pack', 'dozen', 'box'];

// Trims a code (SKU or barcode). A blank form field becomes "not set"
// (undefined) instead of "", so the unique indexes below ignore it.
const cleanCode = (value) => {
  if (typeof value !== 'string') return value;
  const cleaned = value.trim().toUpperCase();
  return cleaned === '' ? undefined : cleaned;
};

const productSchema = new Schema(
  {
    shopId: {
      type: Schema.Types.ObjectId,
      ref: 'Shop',
      required: [true, 'Shop is required'],
    },
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      minlength: [2, 'Product name must be at least 2 characters'],
      maxlength: [120, 'Product name must be at most 120 characters'],
    },
    sku: {
      type: String,
      set: cleanCode,
      maxlength: [40, 'SKU must be at most 40 characters'],
    },
    barcode: {
      type: String,
      set: cleanCode,
      match: [/^\d{8,14}$/, 'Barcode must be 8 to 14 digits'],
    },
    category: {
      type: String,
      trim: true,
      default: 'General',
      maxlength: [60, 'Category must be at most 60 characters'],
    },
    unit: {
      type: String,
      enum: { values: UNITS, message: '{VALUE} is not a supported unit' },
      default: 'pcs',
    },
    sellingPrice: {
      type: Number,
      required: [true, 'Selling price is required'],
      min: [0, 'Selling price cannot be negative'],
      set: roundMoney,
    },
    costPrice: {
      type: Number,
      default: 0,
      min: [0, 'Cost price cannot be negative'],
      set: roundMoney,
    },
    reorderLevel: {
      type: Number,
      default: 0,
      min: [0, 'Reorder level cannot be negative'],
      set: roundQty,
    },
    // Cached total of this product's batches. Batch is the source of truth.
    stockQuantity: {
      type: Number,
      default: 0,
      min: [0, 'Stock cannot be negative'],
      set: roundQty,
    },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier' },
    trackExpiry: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// Not stored in the database: worked out whenever it is read.
productSchema.virtual('isLowStock').get(function () {
  return this.stockQuantity <= this.reorderLevel;
});

// One product name per shop (Sugar and sugar count as the same name).
productSchema.index(
  { shopId: 1, name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);

// SKU and barcode are unique within a shop, but only when they are filled in.
productSchema.index(
  { shopId: 1, sku: 1 },
  { unique: true, partialFilterExpression: { sku: { $type: 'string' } } }
);
productSchema.index(
  { shopId: 1, barcode: 1 },
  { unique: true, partialFilterExpression: { barcode: { $type: 'string' } } }
);

// Product lists filtered by category.
productSchema.index({ shopId: 1, category: 1 });

export default mongoose.model('Product', productSchema);
