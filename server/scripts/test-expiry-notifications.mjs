import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Batch from '../src/models/Batch.js';
import Notification from '../src/models/Notification.js';
import Product from '../src/models/Product.js';
import { connectDB } from '../src/config/db.js';
import { getTodayIST, syncExpiryAlertsForShop } from '../src/services/notificationService.js';

const addDays = (dateStr, days) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
};

await connectDB();
const shopA = new mongoose.Types.ObjectId();
const shopB = new mongoose.Types.ObjectId();
const receivedAt = new Date(Date.now() - 30 * 86400000);
const todayIST = getTodayIST();
const batchIds = [];
const productIds = [];

try {
  const prodA = await Product.collection.insertOne({
    shopId: shopA,
    name: 'Test Milk',
    unit: 'pcs',
    reorderLevel: 5,
    stockQuantity: 50,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const prodB = await Product.collection.insertOne({
    shopId: shopB,
    name: 'Other Shop Bread',
    unit: 'pcs',
    reorderLevel: 5,
    stockQuantity: 10,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  productIds.push(prodA.insertedId, prodB.insertedId);

  const makeBatch = async (shopId, productId, batchNumber, offsetDays, qty = 5) => {
    const b = await Batch.create({
      shopId,
      productId,
      batchNumber,
      quantityReceived: 10,
      quantityRemaining: qty,
      costPrice: 20,
      expiryDate: addDays(todayIST, offsetDays),
      receivedAt,
    });
    batchIds.push(b._id);
    return b;
  };

  const bSafe = await makeBatch(shopA, prodA.insertedId, 'SAFE-10', 10);
  const b7d = await makeBatch(shopA, prodA.insertedId, 'WARN-7', 6);
  const b3d = await makeBatch(shopA, prodA.insertedId, 'CRIT-3', 3);
  const b0d = await makeBatch(shopA, prodA.insertedId, 'TODAY-0', 0);
  const bExp = await makeBatch(shopA, prodA.insertedId, 'EXP-1', -2);
  const bEmpty = await makeBatch(shopA, prodA.insertedId, 'ZERO-QTY', -1, 0);
  const bOther = await makeBatch(shopB, prodB.insertedId, 'SHOPB-EXP', -1);

  const first = await syncExpiryAlertsForShop(shopA);
  assert.equal(first.created, 4);

  const notesA = await Notification.find({ shopId: shopA }).lean();
  const byKey = new Map(notesA.map((n) => [n.dedupeKey, n]));
  assert.equal(byKey.get(`expiring_soon:${b7d._id}:7d`)?.severity, 'warning');
  assert.equal(byKey.get(`expiring_soon:${b3d._id}:3d`)?.severity, 'critical');
  assert.match(byKey.get(`expiring_soon:${b0d._id}:3d`)?.message || '', /expires today/i);
  assert.equal(byKey.get(`expired:${bExp._id}`)?.type, 'expired');
  assert.equal(byKey.has(`expiring_soon:${bSafe._id}:7d`), false);
  assert.equal(byKey.has(`expired:${bEmpty._id}`), false);
  assert.equal(notesA.some((n) => String(n.batchId) === String(bOther._id)), false);
  console.log('PASS 1: creates 7d, 3d, 0d, and expired alerts; ignores >7d, 0 qty, and other shop');

  const second = await syncExpiryAlertsForShop(shopA);
  assert.equal(second.created, 0);
  assert.equal(second.unchanged, 4);
  console.log('PASS 2: avoids duplicate active expiry notifications');

  await Batch.updateOne({ _id: b7d._id }, { $set: { expiryDate: addDays(todayIST, 2) } });
  const to3d = await syncExpiryAlertsForShop(shopA);
  assert.equal(to3d.resolved, 1);
  assert.equal(to3d.created, 1);
  const active3d = await Notification.findOne({ shopId: shopA, batchId: b7d._id, status: 'active' });
  assert.equal(active3d?.dedupeKey, `expiring_soon:${b7d._id}:3d`);
  console.log('PASS 3: transitions 7d alert to 3d and resolves superseded alert');

  await Batch.updateOne({ _id: b7d._id }, { $set: { expiryDate: addDays(todayIST, -1) } });
  const toExp = await syncExpiryAlertsForShop(shopA);
  assert.equal(toExp.resolved, 1);
  assert.equal(toExp.created, 1);
  const activeExp = await Notification.findOne({ shopId: shopA, batchId: b7d._id, status: 'active' });
  assert.equal(activeExp?.dedupeKey, `expired:${b7d._id}`);
  console.log('PASS 4: transitions 3d alert to expired and resolves superseded alert');

  await Batch.updateOne({ _id: b7d._id }, { $set: { quantityRemaining: 0 } });
  const depleted = await syncExpiryAlertsForShop(shopA);
  assert.equal(depleted.resolved, 1);
  assert.equal(depleted.created, 0);
  console.log('PASS 5: resolves alert when batch stock reaches zero');

  const resB = await syncExpiryAlertsForShop(shopB);
  assert.equal(resB.created, 1);
  console.log('PASS 6: strict shop isolation verified for expiry alerts');

  console.log('ALL 6 LIVE EXPIRY NOTIFICATION TESTS PASSED');
} finally {
  await Notification.deleteMany({ shopId: { $in: [shopA, shopB] } });
  await Batch.deleteMany({ _id: { $in: batchIds } });
  await Product.collection.deleteMany({ _id: { $in: productIds } });
  await mongoose.disconnect();
}
