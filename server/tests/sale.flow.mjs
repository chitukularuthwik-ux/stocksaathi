// Manual check of the sales module over real HTTP.
// Run from server/:
//   node tests/sale.flow.mjs 2>&1 | grep -v -E '(GET|POST) /api/.* ms - '
import mongoose from "mongoose";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { connectDB } from "../src/config/db.js";
import User from "../src/models/User.js";
import Shop from "../src/models/Shop.js";
import Product from "../src/models/Product.js";
import Batch from "../src/models/Batch.js";
import Sale from "../src/models/Sale.js";
import { signToken } from "../src/utils/token.js";
import { todayInIndia } from "../src/utils/dates.js";

if (env.nodeEnv === "production") throw new Error("Refusing to create test data in a production database");

const stamp = Date.now();
const emailA = `sale-test-${stamp}-a@example.com`;
const emailB = `sale-test-${stamp}-b@example.com`;
const emailStaff = `sale-test-${stamp}-staff@example.com`;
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

  const regA = await expectStatus("Register owner A", 201, "POST", "/api/auth/register", { body: { name: "Asha Rao", email: emailA, password: "secret123", shopName: "Sale Test A" } });
  const regB = await expectStatus("Register owner B", 201, "POST", "/api/auth/register", { body: { name: "Bala Rao", email: emailB, password: "secret123", shopName: "Sale Test B" } });
  const authA = "Bearer " + regA.data.token;
  const authB = "Bearer " + regB.data.token;
  const shopIdA = regA.data.shop._id;
  const staff = await User.create({ shopId: shopIdA, name: "Staff Test", email: emailStaff, passwordHash: "not-a-real-hash", role: "staff" });
  const authStaff = "Bearer " + signToken(staff);

  // Create two products with multiple batches
  const sugar = await Product.create({ shopId: shopIdA, name: "Loose Sugar", unit: "kg", sellingPrice: 50, costPrice: 40, stockQuantity: 7 });
  const milk = await Product.create({ shopId: shopIdA, name: "Toned Milk", unit: "pack", sellingPrice: 30, costPrice: 24, trackExpiry: true, stockQuantity: 9 });

  const [sugarB1, sugarB2] = await Batch.create([
    { shopId: shopIdA, productId: sugar._id, quantityReceived: 2, quantityRemaining: 2, costPrice: 40, receivedAt: new Date("2026-12-01T00:00:00Z") },
    { shopId: shopIdA, productId: sugar._id, quantityReceived: 5, quantityRemaining: 5, costPrice: 46, receivedAt: new Date("2026-12-10T00:00:00Z") },
  ]);
  const [milkExpired, milkFresh] = await Batch.create([
    { shopId: shopIdA, productId: milk._id, quantityReceived: 5, quantityRemaining: 5, costPrice: 20, receivedAt: new Date("2020-01-01T00:00:00Z"), expiryDate: new Date("2020-01-10T00:00:00Z") },
    { shopId: shopIdA, productId: milk._id, quantityReceived: 4, quantityRemaining: 4, costPrice: 24, receivedAt: new Date("2026-12-15T00:00:00Z"), expiryDate: new Date("2027-06-30T00:00:00Z") },
  ]);

  // Auth & bad ID
  await expectStatus("List sales without token", 401, "GET", "/api/sales");
  await expectStatus("Invalid sale id rejected", 400, "GET", "/api/sales/not-an-id", { auth: authA }, { message: "Invalid sale id" });

  // Multi-item sale with FIFO/FEFO batch deduction
  // Sugar: 3 kg @ 50 = 150 (takes 2 from B1 @ 40 + 1 from B2 @ 44 => cost 124)
  // Milk: 2 pack @ 30 = 60 (skips expired batch, takes 2 from fresh @ 24 => cost 48)
  // Subtotal = 210, discount = 10 => totalAmount = 200, totalCost = 172, profit = 28
  const created = await expectStatus("Create multi-item sale", 201, "POST", "/api/sales", {
    auth: authA,
    body: {
      items: [
        { productId: String(sugar._id), quantity: 3, unitPrice: 50 },
        { productId: String(milk._id), quantity: 2 },
      ],
      discount: 10,
      paymentMethod: "upi",
    },
  });
  const sale = created.data.sale;
  report("  totals and gross profit accurate", sale.subtotal === 210 && sale.discount === 10 && sale.totalAmount === 200 && sale.totalCost === 174 && sale.estimatedGrossProfit === 26, JSON.stringify({ sub: sale.subtotal, tot: sale.totalAmount, cost: sale.totalCost, prof: sale.estimatedGrossProfit }));

  const [b1After, b2After, expAfter, freshAfter, sugarAfter] = await Promise.all([
    Batch.findById(sugarB1._id).lean(),
    Batch.findById(sugarB2._id).lean(),
    Batch.findById(milkExpired._id).lean(),
    Batch.findById(milkFresh._id).lean(),
    Product.findById(sugar._id).lean(),
  ]);
  report("  FIFO deducted sugar batches (B1=0, B2=4, stock=4)", b1After.quantityRemaining === 0 && b2After.quantityRemaining === 4 && sugarAfter.stockQuantity === 4);
  report("  expired milk batch skipped, fresh batch deducted (exp=5, fresh=2)", expAfter.quantityRemaining === 5 && freshAfter.quantityRemaining === 2);

  // Validation & transaction rollback (no partial deduction)
  await expectStatus("Fractional qty on pack unit rejected", 400, "POST", "/api/sales", { auth: authA, body: { items: [{ productId: String(milk._id), quantity: 1.5 }] } }, { fields: ["quantity"] });
  await expectStatus("Discount exceeding subtotal rejected", 400, "POST", "/api/sales", { auth: authA, body: { items: [{ productId: String(sugar._id), quantity: 1 }], discount: 500 } });
  await expectStatus("Insufficient stock rolls back entire sale", 409, "POST", "/api/sales", {
    auth: authA,
    body: {
      items: [
        { productId: String(sugar._id), quantity: 1 }, // available (4)
        { productId: String(milk._id), quantity: 3 },  // only 2 fresh left
      ],
    },
  });
  const sugarAfterFail = await Product.findById(sugar._id).lean();
  report("  sugar stock untouched after rollback (still 4)", sugarAfterFail.stockQuantity === 4);

  // History, details, daily & monthly summaries
  const list = await expectStatus("List sales history", 200, "GET", "/api/sales?paymentMethod=upi", { auth: authA });
  report("  returns 1 UPI sale", list.data.sales.length === 1 && list.data.sales[0]._id === sale._id);
  await expectStatus("Get sale details", 200, "GET", `/api/sales/${sale._id}`, { auth: authA });

  const today = todayInIndia();
  const daily = await expectStatus("Daily sales summary", 200, "GET", `/api/sales/summary/daily?date=${today}`, { auth: authA });
  report("  daily revenue=200, cost=174, profit=26", daily.data.summary.salesCount === 1 && daily.data.summary.revenue === 200 && daily.data.summary.cost === 174 && daily.data.summary.estimatedGrossProfit === 26);

  const monthly = await expectStatus("Monthly sales summary", 200, "GET", `/api/sales/summary/monthly?month=${today.slice(0, 7)}`, { auth: authA });
  report("  monthly revenue=200, profit=26, 1 day in breakdown", monthly.data.summary.salesCount === 1 && monthly.data.summary.estimatedGrossProfit === 26 && monthly.data.dailyBreakdown.length === 1);

  // Staff permissions & cancellation
  await expectStatus("Staff cannot cancel sale", 403, "POST", `/api/sales/${sale._id}/cancel`, { auth: authStaff });
  await expectStatus("Owner cancels sale", 200, "POST", `/api/sales/${sale._id}/cancel`, { auth: authA });
  await expectStatus("Cancelling twice rejected", 409, "POST", `/api/sales/${sale._id}/cancel`, { auth: authA });

  const [b1Restored, b2Restored, sugarRestored, dailyAfterCancel] = await Promise.all([
    Batch.findById(sugarB1._id).lean(),
    Batch.findById(sugarB2._id).lean(),
    Product.findById(sugar._id).lean(),
    request("GET", `/api/sales/summary/daily?date=${today}`, { auth: authA }),
  ]);
  report("  stock restored to original batches (B1=2, B2=5, stock=7)", b1Restored.quantityRemaining === 2 && b2Restored.quantityRemaining === 5 && sugarRestored.stockQuantity === 7);
  report("  cancelled sale excluded from daily summary", dailyAfterCancel.data.summary.salesCount === 0 && dailyAfterCancel.data.summary.revenue === 0);

  // Cross-shop isolation
  await expectStatus("Shop B cannot sell Shop A's product", 404, "POST", "/api/sales", { auth: authB, body: { items: [{ productId: String(sugar._id), quantity: 1 }] } });
  await expectStatus("Shop B cannot view Shop A's sale", 404, "GET", `/api/sales/${sale._id}`, { auth: authB });
  await expectStatus("Shop B cannot cancel Shop A's sale", 404, "POST", `/api/sales/${sale._id}/cancel`, { auth: authB });
  const listB = await expectStatus("Shop B sees empty sales history", 200, "GET", "/api/sales", { auth: authB });
  report("  zero sales for Shop B", listB.data.sales.length === 0);
} catch (error) {
  failed++;
  console.log("FAILED:", error.message);
} finally {
  try {
    const users = await User.find({ email: { $in: [emailA, emailB, emailStaff] } });
    const shopIds = users.map((u) => u.shopId);
    const saDel = await Sale.deleteMany({ shopId: { $in: shopIds } });
    const bDel = await Batch.deleteMany({ shopId: { $in: shopIds } });
    const pDel = await Product.deleteMany({ shopId: { $in: shopIds } });
    const sDel = await Shop.deleteMany({ _id: { $in: shopIds } });
    const uDel = await User.deleteMany({ _id: { $in: users.map((u) => u._id) } });
    console.log(`Test data removed: ${uDel.deletedCount} users, ${sDel.deletedCount} shops, ${pDel.deletedCount} products, ${bDel.deletedCount} batches, ${saDel.deletedCount} sales`);
  } catch (error) {
    console.log("Could not remove test data:", error.message);
  }
  console.log(failed === 0 ? `\nAll ${passed} checks passed` : `\n${failed} FAILED, ${passed} passed`);
  server?.closeAllConnections();
  server?.close();
  await mongoose.disconnect();
  setTimeout(() => process.exit(0), 3000).unref();
}
