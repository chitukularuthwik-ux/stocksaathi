import mongoose from 'mongoose';
import { roundQty } from '../utils/numbers.js';

const { Schema } = mongoose;

export const FORECAST_METHODS = ['moving_average', 'linear_regression', 'random_forest'];

// Forecasts are only a guess about the future, so old ones are deleted
// automatically. This also keeps the free 512 MB database small.
const FORECAST_KEEP_SECONDS = 60 * 60 * 24 * 30; // 30 days

const wholeNumber = {
  validator: Number.isInteger,
  message: '{PATH} must be a whole number',
};

// One current forecast per product. The ML service replaces it each time it
// runs, so this collection always holds the latest prediction.
const forecastSchema = new Schema(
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
    // The forecast covers the next this-many days.
    horizonDays: {
      type: Number,
      default: 7,
      min: [1, 'Horizon must be at least 1 day'],
      max: [90, 'Horizon must be at most 90 days'],
      validate: wholeNumber,
    },
    // Expected units sold during the horizon.
    predictedDemand: {
      type: Number,
      required: [true, 'Predicted demand is required'],
      min: [0, 'Predicted demand cannot be negative'],
      set: roundQty,
    },
    // Stock on hand when the forecast was made (shows why it suggests a reorder).
    stockAtForecast: {
      type: Number,
      default: 0,
      min: [0, 'Stock cannot be negative'],
      set: roundQty,
    },
    // Units to order: demand over lead time plus cover days, minus stock.
    suggestedReorderQuantity: {
      type: Number,
      default: 0,
      min: [0, 'Suggested quantity cannot be negative'],
      set: roundQty,
    },
    method: {
      type: String,
      enum: { values: FORECAST_METHODS, message: '{VALUE} is not a supported method' },
      default: 'moving_average',
    },
    // How many days of sales history the prediction is based on.
    historyDays: {
      type: Number,
      default: 0,
      min: [0, 'History days cannot be negative'],
      validate: wholeNumber,
    },
    // A plain-language explanation shown to the shopkeeper.
    reason: {
      type: String,
      trim: true,
      maxlength: [300, 'Reason must be at most 300 characters'],
    },
    generatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// Only one current forecast per product in a shop.
forecastSchema.index({ shopId: 1, productId: 1 }, { unique: true });

// Delete forecasts 30 days after they were generated. MongoDB only allows this
// kind of automatic deletion on a single-field index.
forecastSchema.index({ generatedAt: 1 }, { expireAfterSeconds: FORECAST_KEEP_SECONDS });

export default mongoose.model('Forecast', forecastSchema);
