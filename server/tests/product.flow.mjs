// Manual check of the product module over real HTTP.
// Run from server/:
//   node tests/product.flow.mjs 2>&1 | grep -v -E '(GET|POST|PATCH|DELETE) /api/.* ms - '
import mongoose from "mongoose";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { connectDB } from "../src/config/db.js";
import User from "../src/models/User.js";
import Shop from "../src/models/Shop.js";
import Product from "../src/models/Product.js";
import Batch from "../src/models/Batch.js";
import { signToken } from "../src/utils/token.js";

if (env.nodeEnv === "production") throw new Error("Refusing to create test data in a production database");

const stamp = Date.now();
const emailA = `prod-test-${stamp}-a@example.com`;
const emailB = `prod-test-${stamp}-b@example.com`;
const emailStaff = `prod-test-${stamp}-staff@example.com`;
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

  const regA = await expectStatus("Register owner A", 201, "POST", "/api/auth/register", { body: { name: "Asha Rao", email: emailA, password: "secret123", shopName: "Prod Test A" } });
  const regB = await expectStatus("Register owner B", 201, "POST", "/api/auth/register", { body: { name: "Bala Rao", email: emailB, password: "secret123", shopName: "Prod Test B" } });
  const authA = "Bearer " + regA.data.token;
  const authB = "Bearer " + regB.data.token;
  const shopIdA = regA.data.shop._id;
  const staff = await User.create({ shopId: shopIdA, name: "Staff Test", email: emailStaff, passwordHash: "not-a-real-hash", role: "staff" });
  const authStaff = "Bearer " + signToken(staff);

  // Auth & bad ID
  await expectStatus("List products without token", 401, "GET", "/api/products");
  await expectStatus("Invalid product id rejected", 400, "GET", "/api/products/not-an-id", { auth: authA }, { message: "Invalid product id" });

  // Create products (with and without opening stock)
  const p1 = await expectStatus("Create Milk with opening stock", 201, "POST", "/api/products", {
    auth: authA,
    body: {
      name: "Toned Milk 500ml", sku: "milk-500", barcode: "8901234567890", category: "Dairy",
      unit: "pack", sellingPrice: 28, costPrice: 24, reorderLevel: 5, trackExpiry: true,
      openingStock: { quantity: 10, expiryDate: "2027-06-30", batchNumber: "M-01" },
    },
  });
  const milkId = p1.data.product._id;
  report("  stock synced and batch created", p1.data.product.stockQuantity === 10 && p1.data.inventory.availableQuantity === 10 && p1.data.inventory.batchCount === 1);

  const p2 = await expectStatus("Create Sugar (low stock)", 201, "POST", "/api/products", {
    auth: authA,
    body: { name: "Loose Sugar", category: "Staples", unit: "kg", sellingPrice: 46, costPrice: 40, reorderLevel: 10, openingStock: { quantity: 3 } },
  });
  const sugarId = p2.data.product._id;

  const p3 = await expectStatus("Create Salt (no stock)", 201, "POST", "/api/products", {
    auth: authA,
    body: { name: "Iodized Salt", category: "Staples", unit: "pack", sellingPrice: 20, costPrice: 15, reorderLevel: 0 },
  });
  const saltId = p3.data.product._id;

  // Duplicates & validation
  await expectStatus("Duplicate name (case-insensitive)", 409, "POST", "/api/products", { auth: authA, body: { name: "toned milk 500ml", sellingPrice: 30 } }, { fields: ["name"] });
  await expectStatus("Duplicate SKU rejected", 409, "POST", "/api/products", { auth: authA, body: { name: "Curd", sku: "MILK-500", sellingPrice: 35 } }, { fields: ["sku"] });
  await expectStatus("Duplicate barcode rejected", 409, "POST", "/api/products", { auth: authA, body: { name: "Curd", barcode: "8901234567890", sellingPrice: 35 } }, { fields: ["barcode"] });
  await expectStatus("trackExpiry without expiryDate rejected", 400, "POST", "/api/products", { auth: authA, body: { name: "Paneer", sellingPrice: 90, trackExpiry: true, openingStock: { quantity: 4 } } }, { fields: ["openingStock.expiryDate"] });

  // List, search, filter, sort, pagination, categories
  const page1 = await expectStatus("Paginated list (limit=2, page=1)", 200, "GET", "/api/products?page=1&limit=2&sort=name", { auth: authA });
  report("  page 1 has 2 of 3 items and hasNextPage", page1.data.products.length === 2 && page1.data.pagination.totalItems === 3 && page1.data.pagination.hasNextPage === true);
  const searched = await expectStatus("Search by barcode", 200, "GET", "/api/products?search=89012345", { auth: authA });
  report("  search returns only Milk", searched.data.products.length === 1 && searched.data.products[0]._id === milkId);
  const byCat = await expectStatus("Filter by category (staples)", 200, "GET", "/api/products?category=staples", { auth: authA });
  report("  category filter returns 2 staples", byCat.data.products.length === 2);
  const low = await expectStatus("Filter lowStock=true", 200, "GET", "/api/products?lowStock=true", { auth: authA });
  report("  lowStock excludes Milk (10 > 5)", !low.data.products.some((p) => p._id === milkId) && low.data.products.some((p) => p._id === sugarId));
  const cats = await expectStatus("List categories", 200, "GET", "/api/products/categories", { auth: authA });
  report("  returns Dairy and Staples", JSON.stringify(cats.data.categories) === JSON.stringify(["Dairy", "Staples"]));

  // Batches & details (earliest expiry first)
  await expectStatus("Batch without expiry on trackExpiry product rejected", 400, "POST", `/api/products/${milkId}/batches`, { auth: authA, body: { quantity: 5 } }, { fields: ["expiryDate"] });
  const b2 = await expectStatus("Add earlier-expiring batch to Milk", 201, "POST", `/api/products/${milkId}/batches`, { auth: authA, body: { quantity: 5, expiryDate: "2027-03-15", batchNumber: "M-02" } });
  report("  stock updated to 15 and costPrice inherited (24)", b2.data.product.stockQuantity === 15 && b2.data.batch.costPrice === 24);
  const detail = await expectStatus("Get Milk details", 200, "GET", `/api/products/${milkId}`, { auth: authA });
  report("  batches sorted earliest expiry first", detail.data.inventory.batches[0].batchNumber === "M-02" && detail.data.inventory.batches[1].batchNumber === "M-01");

  // Update product & unit lock
  const upd = await expectStatus("Update Milk prices and clear SKU", 200, "PATCH", `/api/products/${milkId}`, { auth: authA, body: { sellingPrice: 30, costPrice: 25, reorderLevel: 8, sku: "", stockQuantity: 999 } });
  report("  prices updated, SKU cleared, stockQuantity ignored", upd.data.product.sellingPrice === 30 && upd.data.product.costPrice === 25 && upd.data.product.sku === undefined && upd.data.product.stockQuantity === 15);
  await expectStatus("Changing unit after stock received rejected", 409, "PATCH", `/api/products/${milkId}`, { auth: authA, body: { unit: "l" } }, { fields: ["unit"] });

  // Staff permissions & delete / archive / restore
  await expectStatus("Staff cannot delete product", 403, "DELETE", `/api/products/${saltId}`, { auth: authStaff });
  await expectStatus("Owner cannot delete product with remaining stock", 409, "DELETE", `/api/products/${milkId}`, { auth: authA });
  const hardDel = await expectStatus("Owner deletes product with no batch history", 200, "DELETE", `/api/products/${saltId}`, { auth: authA });
  report("  hard deleted", hardDel.data.deleted === true && hardDel.data.archived === false);

  await Batch.updateMany({ shopId: shopIdA, productId: sugarId }, { $set: { quantityRemaining: 0 } });
  await Product.updateOne({ _id: sugarId }, { $set: { stockQuantity: 0 } });
  const archived = await expectStatus("Owner archives product with batch history", 200, "DELETE", `/api/products/${sugarId}`, { auth: authA });
  report("  archived instead of deleted", archived.data.deleted === false && archived.data.archived === true);
  const onlyArchived = await expectStatus("List archived products", 200, "GET", "/api/products?status=archived", { auth: authA });
  report("  Sugar appears in archived list", onlyArchived.data.products.length === 1 && onlyArchived.data.products[0]._id === sugarId);
  await expectStatus("Staff cannot restore archived product", 403, "POST", `/api/products/${sugarId}/restore`, { auth: authStaff });
  const restored = await expectStatus("Owner restores archived product", 200, "POST", `/api/products/${sugarId}/restore`, { auth: authA });
  report("  Sugar is active again", restored.data.product.isActive === true);

  // Cross-shop isolation (Shop B cannot see or touch Shop A's products)
  const listB = await expectStatus("Shop B sees empty product list", 200, "GET", "/api/products", { auth: authB });
  report("  zero products for Shop B", listB.data.products.length === 0);
  await expectStatus("Shop B cannot read Shop A's product", 404, "GET", `/api/products/${milkId}`, { auth: authB });
  await expectStatus("Shop B cannot update Shop A's product", 404, "PATCH", `/api/products/${milkId}`, { auth: authB, body: { sellingPrice: 1 } });
  await expectStatus("Shop B cannot add batch to Shop A's product", 404, "POST", `/api/products/${milkId}/batches`, { auth: authB, body: { quantity: 5, expiryDate: "2027-06-30" } });
  await expectStatus("Shop B cannot delete Shop A's product", 404, "DELETE", `/api/products/${milkId}`, { auth: authB });
  await expectStatus("Shop B cannot restore Shop A's product", 404, "POST", `/api/products/${milkId}/restore`, { auth: authB });
} catch (error) {
  failed++;
  console.log("FAILED:", error.message);
} finally {
  try {
    const users = await User.find({ email: { $in: [emailA, emailB, emailStaff] } });
    const shopIds = users.map((u) => u.shopId);
    const bDel = await Batch.deleteMany({ shopId: { $in: shopIds } });
    const pDel = await Product.deleteMany({ shopId: { $in: shopIds } });
    const sDel = await Shop.deleteMany({ _id: { $in: shopIds } });
    const uDel = await User.deleteMany({ _id: { $in: users.map((u) => u._id) } });
    console.log(`Test data removed: ${uDel.deletedCount} users, ${sDel.deletedCount} shops, ${pDel.deletedCount} products, ${bDel.deletedCount} batches`);
  } catch (error) {
    console.log("Could not remove test data:", error.message);
  }
  console.log(failed === 0 ? `\nAll ${passed} checks passed` : `\n${failed} FAILED, ${passed} passed`);
  server?.closeAllConnections();
  server?.close();
  await mongoose.disconnect();
  setTimeout(() => process.exit(0), 3000).unref();
}
