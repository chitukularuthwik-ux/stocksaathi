// Manual check of the purchase module over real HTTP.
// Run from server/:
//   node tests/purchase.flow.mjs 2>&1 | grep -v -E '(GET|POST) /api/.* ms - '
import mongoose from "mongoose";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { connectDB } from "../src/config/db.js";
import User from "../src/models/User.js";
import Shop from "../src/models/Shop.js";
import Supplier from "../src/models/Supplier.js";
import Product from "../src/models/Product.js";
import Batch from "../src/models/Batch.js";
import Purchase from "../src/models/Purchase.js";
import { signToken } from "../src/utils/token.js";
import { todayInIndia } from "../src/utils/dates.js";

if (env.nodeEnv === "production") throw new Error("Refusing to create test data in a production database");

const stamp = Date.now();
const emailA = `pur-test-${stamp}-a@example.com`;
const emailB = `pur-test-${stamp}-b@example.com`;
const emailStaff = `pur-test-${stamp}-staff@example.com`;
let server, base;
let passed = 0, failed = 0;

const report = (label, ok, detail = "") => {
  ok ? passed++ : failed++;
  console.log((ok ? "PASS  " : "FAIL  ") + label + (ok ? "" : "   <- " + detail));
};

const request = async (method, path, { body, auth } = {}) => {
  const headers = { "Content-Type": "application/json" };
  if (auth) headers.Authorization = auth;
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json() };
};

const expectStatus = async (label, expected, method, path, options = {}, extra = {}) => {
  const res = await request(method, path, options);
  const fields = (res.data.errors ?? []).map((e) => e.field).sort().join(",");
  let ok = res.status === expected;
  if (extra.message) ok = ok && res.data.message === extra.message;
  if (extra.fields) ok = ok && fields === [...extra.fields].sort().join(",");
  report(label, ok, `got ${res.status} "${res.data.message ?? "ok"}" ${fields}`);
  return res;
};

try {
  await connectDB();
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = "http://localhost:" + server.address().port;

  const regA = await expectStatus("Register owner A", 201, "POST", "/api/auth/register", { body: { name: "Asha Rao", email: emailA, password: "secret123", shopName: "Pur Test A" } });
  const regB = await expectStatus("Register owner B", 201, "POST", "/api/auth/register", { body: { name: "Bala Rao", email: emailB, password: "secret123", shopName: "Pur Test B" } });
  const authA = "Bearer " + regA.data.token;
  const authB = "Bearer " + regB.data.token;
  const shopIdA = regA.data.shop._id;
  const shopIdB = regB.data.shop._id;
  const staff = await User.create({ shopId: shopIdA, name: "Staff Test", email: emailStaff, passwordHash: "not-a-real-hash", role: "staff" });
  const authStaff = "Bearer " + signToken(staff);

  const [supA1, supA2, supB1] = await Supplier.create([
    { shopId: shopIdA, name: "Sharma Traders" },
    { shopId: shopIdA, name: "Patel Dairy" },
    { shopId: shopIdB, name: "Shop B Supplier" },
  ]);
  const [sugar, milk, prodB] = await Product.create([
    { shopId: shopIdA, name: "Loose Sugar", unit: "kg", sellingPrice: 50, costPrice: 38 },
    { shopId: shopIdA, name: "Toned Milk", unit: "pack", sellingPrice: 30, costPrice: 22, trackExpiry: true },
    { shopId: shopIdB, name: "Shop B Rice", unit: "kg", sellingPrice: 80, costPrice: 65 },
  ]);

  // Auth & bad ID
  await expectStatus("List purchases without token", 401, "GET", "/api/purchases");
  await expectStatus("Invalid purchase id rejected", 400, "GET", "/api/purchases/not-an-id", { auth: authA }, { message: "Invalid purchase id" });

  // Validation checks
  await expectStatus("trackExpiry product without expiryDate rejected", 400, "POST", "/api/purchases", {
    auth: authA,
    body: { supplierId: String(supA1._id), items: [{ productId: String(milk._id), quantity: 10, costPrice: 24 }] },
  }, { fields: ["items.0.expiryDate"] });
  await expectStatus("Fractional qty on pack unit rejected", 400, "POST", "/api/purchases", {
    auth: authA,
    body: { supplierId: String(supA1._id), items: [{ productId: String(milk._id), quantity: 2.5, costPrice: 24, expiryDate: "2027-06-30" }] },
  }, { fields: ["items.0.quantity"] });

  // Create multi-item purchase: 10 kg sugar @ 42 (420) + 20 pack milk @ 25 (500) = 920
  const p1 = await expectStatus("Create multi-item purchase", 201, "POST", "/api/purchases", {
    auth: authA,
    body: {
      supplierId: String(supA1._id),
      invoiceNumber: " inv-101 ",
      items: [
        { productId: String(sugar._id), quantity: 10, costPrice: 42, batchNumber: "S-01" },
        { productId: String(milk._id), quantity: 20, costPrice: 25, batchNumber: "M-01", expiryDate: "2027-06-30" },
      ],
    },
  });
  const pur1Id = p1.data.purchase._id;
  report("  totalAmount=920, invoice=INV-101, 2 batches created", p1.data.purchase.totalAmount === 920 && p1.data.purchase.invoiceNumber === "INV-101" && p1.data.batches.length === 2);

  const [sugarAfter, milkAfter] = await Promise.all([
    Product.findById(sugar._id).lean(),
    Product.findById(milk._id).lean(),
  ]);
  report("  stock and costPrice updated on both products", sugarAfter.stockQuantity === 10 && sugarAfter.costPrice === 42 && milkAfter.stockQuantity === 20 && milkAfter.costPrice === 25);

  // Duplicate invoice rejected
  await expectStatus("Duplicate invoice for same supplier rejected", 409, "POST", "/api/purchases", {
    auth: authA,
    body: { supplierId: String(supA1._id), invoiceNumber: "INV-101", items: [{ productId: String(sugar._id), quantity: 5, costPrice: 42 }] },
  }, { fields: ["invoiceNumber"] });

  // List & filter by supplier and date
  const today = todayInIndia();
  const bySup = await expectStatus("Filter purchases by supplier and date", 200, "GET", `/api/purchases?supplierId=${supA1._id}&from=${today}&to=${today}`, { auth: authA });
  report("  returns 1 purchase for Sharma Traders today", bySup.data.purchases.length === 1 && bySup.data.purchases[0]._id === pur1Id);
  const byOtherSup = await expectStatus("Filter by supplier with no purchases", 200, "GET", `/api/purchases?supplierId=${supA2._id}`, { auth: authA });
  report("  returns 0 purchases for Patel Dairy", byOtherSup.data.purchases.length === 0);

  const detail = await expectStatus("Get purchase details", 200, "GET", `/api/purchases/${pur1Id}`, { auth: authA });
  report("  includes populated supplier and 2 batches", detail.data.purchase.supplierId?.name === "Sharma Traders" && detail.data.batches.length === 2);

  // Staff cannot cancel; cannot cancel if stock was partially used
  await expectStatus("Staff cannot cancel purchase", 403, "POST", `/api/purchases/${pur1Id}/cancel`, { auth: authStaff });
  await Batch.updateOne({ purchaseId: pur1Id, productId: sugar._id }, { $set: { quantityRemaining: 8 } });
  await expectStatus("Cannot cancel purchase with partially used stock", 409, "POST", `/api/purchases/${pur1Id}/cancel`, { auth: authA });

  // Restore batch to untouched, then owner cancels
  await Batch.updateOne({ purchaseId: pur1Id, productId: sugar._id }, { $set: { quantityRemaining: 10 } });
  await expectStatus("Owner cancels untouched purchase", 200, "POST", `/api/purchases/${pur1Id}/cancel`, { auth: authA });
  await expectStatus("Cancelling twice rejected", 409, "POST", `/api/purchases/${pur1Id}/cancel`, { auth: authA });

  const [sugarRev, milkRev, remainingBatches] = await Promise.all([
    Product.findById(sugar._id).lean(),
    Product.findById(milk._id).lean(),
    Batch.countDocuments({ purchaseId: pur1Id }),
  ]);
  report("  stock reversed to 0 and batches removed", sugarRev.stockQuantity === 0 && milkRev.stockQuantity === 0 && remainingBatches === 0);

  // Cross-shop isolation
  await expectStatus("Shop B cannot use Shop A's supplier", 404, "POST", "/api/purchases", { auth: authB, body: { supplierId: String(supA1._id), items: [{ productId: String(prodB._id), quantity: 1, costPrice: 60 }] } });
  await expectStatus("Shop B cannot purchase Shop A's product", 404, "POST", "/api/purchases", { auth: authB, body: { supplierId: String(supB1._id), items: [{ productId: String(sugar._id), quantity: 1, costPrice: 40 }] } });
  await expectStatus("Shop B cannot view Shop A's purchase", 404, "GET", `/api/purchases/${pur1Id}`, { auth: authB });
  await expectStatus("Shop B cannot cancel Shop A's purchase", 404, "POST", `/api/purchases/${pur1Id}/cancel`, { auth: authB });
  const listB = await expectStatus("Shop B sees empty purchase history", 200, "GET", "/api/purchases", { auth: authB });
  report("  zero purchases for Shop B", listB.data.purchases.length === 0);
} catch (error) {
  failed++;
  console.log("FAILED:", error.message);
} finally {
  try {
    const users = await User.find({ email: { $in: [emailA, emailB, emailStaff] } });
    const shopIds = users.map((u) => u.shopId);
    const purDel = await Purchase.deleteMany({ shopId: { $in: shopIds } });
    const bDel = await Batch.deleteMany({ shopId: { $in: shopIds } });
    const pDel = await Product.deleteMany({ shopId: { $in: shopIds } });
    const supDel = await Supplier.deleteMany({ shopId: { $in: shopIds } });
    const sDel = await Shop.deleteMany({ _id: { $in: shopIds } });
    const uDel = await User.deleteMany({ _id: { $in: users.map((u) => u._id) } });
    console.log(`Test data removed: ${uDel.deletedCount} users, ${sDel.deletedCount} shops, ${supDel.deletedCount} suppliers, ${pDel.deletedCount} products, ${bDel.deletedCount} batches, ${purDel.deletedCount} purchases`);
  } catch (error) {
    console.log("Could not remove test data:", error.message);
  }
  console.log(failed === 0 ? `\nAll ${passed} checks passed` : `\n${failed} FAILED, ${passed} passed`);
  server?.closeAllConnections();
  server?.close();
  await mongoose.disconnect();
  setTimeout(() => process.exit(0), 3000).unref();
}
