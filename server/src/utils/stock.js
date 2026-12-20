import mongoose from 'mongoose';
import Batch from '../models/Batch.js';
import Product from '../models/Product.js';
import { roundQty } from './numbers.js';

// A product's stock is the total still left in its batches. The batches are the
// truth, and Product.stockQuantity is a saved copy of that total. This adds up
// the batches and saves the copy. Call it inside the same transaction as any
// change to a batch (receiving stock now, sales and purchases later).
export const recalculateStock = async (shopId, productId, session) => {
  const match = {
    shopId: new mongoose.Types.ObjectId(String(shopId)),
    productId: new mongoose.Types.ObjectId(String(productId)),
    quantityRemaining: { $gt: 0 },
  };
  const [result] = await Batch.aggregate([
    { $match: match },
    { $group: { _id: null, total: { $sum: '$quantityRemaining' } } },
  ]).session(session);

  const total = roundQty(result?.total ?? 0);
  await Product.updateOne({ _id: match.productId, shopId: match.shopId }, { $set: { stockQuantity: total } }, { session });
  return total;
};
