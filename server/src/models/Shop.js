import mongoose from 'mongoose';
import { BUSINESS_TYPES } from '../constants/businessTypes.js';

const { Schema } = mongoose;

const wholeNumber = {
  validator: Number.isInteger,
  message: '{PATH} must be a whole number',
};

const shopSchema = new Schema(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner is required'],
    },
    name: {
      type: String,
      required: [true, 'Shop name is required'],
      trim: true,
      minlength: [2, 'Shop name must be at least 2 characters'],
      maxlength: [100, 'Shop name must be at most 100 characters'],
    },
    phone: {
      type: String,
      trim: true,
      match: [/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'],
    },
    address: {
      line: { type: String, trim: true, maxlength: [200, 'Address is too long'] },
      city: { type: String, trim: true, maxlength: [60, 'City name is too long'] },
      state: { type: String, trim: true, maxlength: [60, 'State name is too long'] },
      pincode: {
        type: String,
        trim: true,
        match: [/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code'],
      },
    },
    businessType: {
      type: String,
      enum: {
        values: BUSINESS_TYPES,
        message: 'Business type must be one of: ' + BUSINESS_TYPES.join(', '),
      },
    },
    settings: {
      expiryAlertDays: {
        type: Number,
        default: 30,
        min: [1, 'Expiry alert days must be at least 1'],
        max: [365, 'Expiry alert days must be at most 365'],
        validate: wholeNumber,
      },
      reorderCoverDays: {
        type: Number,
        default: 7,
        min: [1, 'Reorder cover days must be at least 1'],
        max: [60, 'Reorder cover days must be at most 60'],
        validate: wholeNumber,
      },
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

shopSchema.index({ ownerId: 1, name: 1 }, { unique: true });

export default mongoose.model('Shop', shopSchema);
