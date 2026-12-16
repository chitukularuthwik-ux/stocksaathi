import mongoose from 'mongoose';

const { Schema } = mongoose;

const supplierSchema = new Schema(
  {
    shopId: {
      type: Schema.Types.ObjectId,
      ref: 'Shop',
      required: [true, 'Shop is required'],
    },
    name: {
      type: String,
      required: [true, 'Supplier name is required'],
      trim: true,
      minlength: [2, 'Supplier name must be at least 2 characters'],
      maxlength: [100, 'Supplier name must be at most 100 characters'],
    },
    phone: {
      type: String,
      trim: true,
      match: [/^\+?[0-9][0-9\s-]{6,14}$/, 'Enter a valid phone number'],
    },
    leadTimeDays: {
      type: Number,
      default: 2,
      min: [0, 'Lead time cannot be negative'],
      max: [60, 'Lead time must be at most 60 days'],
      validate: {
        validator: Number.isInteger,
        message: 'Lead time must be a whole number of days',
      },
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, 'Notes must be at most 500 characters'],
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

supplierSchema.index({ shopId: 1, name: 1 }, { unique: true });

export default mongoose.model('Supplier', supplierSchema);
