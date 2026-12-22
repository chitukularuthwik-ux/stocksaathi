import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import './../src/config/env.js';
import Shop from '../src/models/Shop.js';
import Product from '../src/models/Product.js';
import Notification from '../src/models/Notification.js';
import {
  listShopNotifications,
  syncLowStockAlertsForShop,
} from '../src/services/notificationService.js';

const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
if (!mongoUri) {
  console.error('Missing MONGODB_URI in server/.env');
  process.exit(1);
}

await mongoose.connect(mongoUri);

const tag = `notiftest-${Date.now()}`;
let shopA = null;
let shopB = null;

try {
  shopA = await Shop.create({ name: `${tag}-A`, ownerId: new mongoose.Types.ObjectId() });
  shopB = await Shop.create({ name: `${tag}-B`, ownerId: new mongoose.Types.ObjectId() });

  const prodLow = await Product.create({
    shopId: shopA._id,
    name: 'Test Oil',
    category: 'Oils & Ghee',
    unit: 'pcs',
    sellingPrice: 150,
    stockQuantity: 10,
    reorderLevel: 10,
    isActive: true,
  });

  const prodZero = await Product.create({
    shopId: shopA._id,
    name: 'Test Rice',
    category: 'Grains',
    unit: 'pack',
    sellingPrice: 300,
    stockQuantity: 0,
    reorderLevel: 5,
    isActive: true,
  });

  const prodHealthy = await Product.create({
    shopId: shopA._id,
    name: 'Test Sugar',
    category: 'Staples',
    unit: 'kg',
    sellingPrice: 50,
    stockQuantity: 25,
    reorderLevel: 10,
    isActive: true,
  });

  const prodOtherShop = await Product.create({
    shopId: shopB._id,
    name: 'Other Shop Tea',
    category: 'Beverages',
    unit: 'pack',
    sellingPrice: 90,
    stockQuantity: 1,
    reorderLevel: 10,
    isActive: true,
  });

  const run1 = await syncLowStockAlertsForShop(shopA._id);
  assert.equal(run1.created, 2);
  assert.equal(run1.summary.warning, 1);
  assert.equal(run1.summary.critical, 1);
  assert.equal(run1.summary.unread, 2);
  console.log('PASS 1: creates warning at reorder level and critical at zero stock');

  const run2 = await syncLowStockAlertsForShop(shopA._id);
  assert.equal(run2.created, 0);
  assert.equal(run2.unchanged, 2);
  console.log('PASS 2: avoids duplicate active alerts');

  await Product.updateOne({ _id: prodLow._id }, { $set: { stockQuantity: 0 } });
  const run3 = await syncLowStockAlertsForShop(shopA._id);
  assert.equal(run3.created, 0);
  assert.equal(run3.updated, 1);
  assert.equal(run3.summary.critical, 2);
  console.log('PASS 3: upgrades existing active warning to critical on zero stock');

  const lowAlert = await Notification.findOne({ shopId: shopA._id, productId: prodLow._id, status: 'active' });
  await Notification.findOneAndUpdate({ _id: lowAlert._id, shopId: shopA._id }, { $set: { isRead: true, readAt: new Date() } });
  const afterRead = await listShopNotifications(shopA._id);
  assert.equal(afterRead.summary.unread, 1);
  console.log('PASS 4: marks notification as read');

  await Product.updateOne({ _id: prodLow._id }, { $set: { stockQuantity: 30 } });
  const run4 = await syncLowStockAlertsForShop(shopA._id);
  assert.equal(run4.resolved, 1);
  assert.equal(run4.summary.resolved, 1);
  assert.equal(run4.summary.active, 1);
  console.log('PASS 5: resolves alert status when stock is replenished above reorder level');

  await Product.updateOne({ _id: prodLow._id }, { $set: { stockQuantity: 2 } });
  const run5 = await syncLowStockAlertsForShop(shopA._id);
  assert.equal(run5.created, 1);
  assert.equal(run5.summary.active, 2);
  console.log('PASS 6: raises a fresh alert if stock drops low again after resolution');

  await Product.updateOne({ _id: prodZero._id }, { $set: { isActive: false } });
  const run6 = await syncLowStockAlertsForShop(shopA._id);
  assert.equal(run6.resolved, 1);
  console.log('PASS 7: resolves active alert when product is deactivated');

  const crossCheck = await Notification.findOne({ shopId: shopB._id, productId: prodLow._id });
  assert.equal(crossCheck, null);
  const runB = await syncLowStockAlertsForShop(shopB._id);
  assert.equal(runB.created, 1);
  const shopADocs = await Notification.find({ shopId: shopA._id, productId: prodOtherShop._id });
  assert.equal(shopADocs.length, 0);
  assert.equal((await listShopNotifications(shopA._id)).notifications.every((n) => String(n.shopId) === String(shopA._id)), true);
  assert.equal(prodHealthy.stockQuantity > prodHealthy.reorderLevel, true);
  console.log('PASS 8: strict shop isolation verified across two shops');

  console.log('ALL 8 LIVE MONGODB SCENARIO TESTS PASSED');
} finally {
  if (shopA) {
    await Notification.deleteMany({ shopId: shopA._id });
    await Product.deleteMany({ shopId: shopA._id });
    await Shop.deleteOne({ _id: shopA._id });
  }
  if (shopB) {
    await Notification.deleteMany({ shopId: shopB._id });
    await Product.deleteMany({ shopId: shopB._id });
    await Shop.deleteOne({ _id: shopB._id });
  }
  await mongoose.disconnect();
}
