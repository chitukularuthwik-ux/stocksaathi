// Manual check of the supplier module over real HTTP.
// Run from server/:
//   node tests/supplier.flow.mjs 2>&1 | grep -v -E '(GET|POST|PATCH|DELETE) /api/.* ms - '
import mongoose from "mongoose";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { connectDB } from "../src/config/db.js";
import User from "../src/models/User.js";
import Shop from "../src/models/Shop.js";
import Product from "../src/models/Product.js";
import Supplier from "../src/models/Supplier.js";
import Purchase from "../src/models/Purchase.js";
import { signToken } from "../src/utils/token.js";

if (env.nodeEnv === "production") throw new Error("Refusing to create test data in a production database");

const stamp = Date.now();
const emailA = `sup-test-${stamp}-a@example.com`;
const emailB = `sup-test-${stamp}-b@example.com`;
const emailStaff = `sup-test-${stamp}-staff@example.com`;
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

  const regA = await expectStatus("Register owner A", 201, "POST", "/api/auth/register", { body: { name: "Asha Rao", email: emailA, password: "secret123", shopName: "Sup Test A" } });
  const regB = await expectStatus("Register owner B", 201, "POST", "/api/auth/register", { body: { name: "Bala Rao", email: emailB, password: "secret123", shopName: "Sup Test B" } });
  const authA = "Bearer " + regA.data.token;
  const authB = "Bearer " + regB.data.token;
  const shopIdA = regA.data.shop._id;
  const shopIdB = regB.data.shop._id;
  const staff = await User.create({ shopId: shopIdA, name: "Staff Test", email: emailStaff, passwordHash: "not-a-real-hash", role: "staff" });
  const authStaff = "Bearer " + signToken(staff);

  const [prodA1, prodA2, prodB1] = await Product.create([
    { shopId: shopIdA, name: "Basmati Rice", sellingPrice: 90 },
    { shopId: shopIdA, name: "Toor Dal", sellingPrice: 140 },
    { shopId: shopIdB, name: "Shop B Sugar", sellingPrice: 45 },
  ]);

  // Auth & bad IDs
  await expectStatus("List suppliers without token", 401, "GET", "/api/suppliers");
  await expectStatus("Invalid supplier id rejected", 400, "GET", "/api/suppliers/not-an-id", { auth: authA }, { message: "Invalid supplier id" });

  // Create suppliers
  const s1 = await expectStatus("Create Sharma Traders with linked product", 201, "POST", "/api/suppliers", {
    auth: authA,
    body: {
      name: " Sharma Traders ", phone: "+91 98765 43210", email: " Sales@Sharma.IN ",
      address: { line: "14 Market Rd", city: "Surat", state: "Gujarat", pincode: "395003" },
      leadTimeDays: 3, productIds: [String(prodA1._id)],
    },
  });
  const sharmaId = s1.data.supplier._id;
  report("  cleaned fields and linked 1 product", s1.data.supplier.name === "Sharma Traders" && s1.data.supplier.email === "sales@sharma.in" && s1.data.products.length === 1 && s1.data.products[0]._id === String(prodA1._id));

  const s2 = await expectStatus("Create Patel Dairy", 201, "POST", "/api/suppliers", {
    auth: authA,
    body: { name: "Patel Dairy", phone: "9123456780", email: "orders@patel.in", address: { city: "Ahmedabad" }, leadTimeDays: 1 },
  });
  const patelId = s2.data.supplier._id;

  await expectStatus("Duplicate supplier name rejected", 409, "POST", "/api/suppliers", { auth: authA, body: { name: "Sharma Traders" } }, { fields: ["name"] });
  await expectStatus("Cannot link Shop B's product on create", 404, "POST", "/api/suppliers", { auth: authA, body: { name: "Sneaky Supplier", productIds: [String(prodB1._id)] } });

  // List, search, pagination
  const page1 = await expectStatus("Paginated list (limit=1, sort=name)", 200, "GET", "/api/suppliers?page=1&limit=1&sort=name", { auth: authA });
  report("  page 1 returns Patel Dairy first", page1.data.suppliers.length === 1 && page1.data.suppliers[0]._id === patelId && page1.data.pagination.totalItems === 2 && page1.data.pagination.hasNextPage === true);
  const byCity = await expectStatus("Search by city (surat)", 200, "GET", "/api/suppliers?search=surat", { auth: authA });
  report("  returns only Sharma Traders", byCity.data.suppliers.length === 1 && byCity.data.suppliers[0]._id === sharmaId);
  const byEmail = await expectStatus("Search by email (patel.in)", 200, "GET", "/api/suppliers?search=patel.in", { auth: authA });
  report("  returns only Patel Dairy", byEmail.data.suppliers.length === 1 && byEmail.data.suppliers[0]._id === patelId);

  // Update supplier (partial address + clear email)
  const upd = await expectStatus("Update Sharma city and clear email", 200, "PATCH", `/api/suppliers/${sharmaId}`, {
    auth: authA,
    body: { address: { city: "Vadodara" }, email: "", leadTimeDays: 4 },
  });
  report("  city updated, line kept, email cleared", upd.data.supplier.address.city === "Vadodara" && upd.data.supplier.address.line === "14 Market Rd" && upd.data.supplier.email === undefined && upd.data.supplier.leadTimeDays === 4);

  // Associate & dissociate products
  const assoc = await expectStatus("Associate Toor Dal with Sharma Traders", 200, "POST", `/api/suppliers/${sharmaId}/products`, { auth: authA, body: { productIds: [String(prodA2._id)] } });
  report("  Sharma now has 2 associated products", assoc.data.products.length === 2);
  await expectStatus("Cannot associate Shop B's product", 404, "POST", `/api/suppliers/${sharmaId}/products`, { auth: authA, body: { productIds: [String(prodB1._id)] } });
  await expectStatus("Remove Toor Dal from Sharma Traders", 200, "DELETE", `/api/suppliers/${sharmaId}/products/${prodA2._id}`, { auth: authA });
  const detail = await expectStatus("Get Sharma details", 200, "GET", `/api/suppliers/${sharmaId}`, { auth: authA });
  report("  Sharma now has 1 associated product", detail.data.products.length === 1 && detail.data.products[0]._id === String(prodA1._id));

  // Staff permissions & delete / archive / restore
  await expectStatus("Staff cannot delete supplier", 403, "DELETE", `/api/suppliers/${patelId}`, { auth: authStaff });
  const hardDel = await expectStatus("Owner hard-deletes supplier with no purchases", 200, "DELETE", `/api/suppliers/${patelId}`, { auth: authA });
  report("  hard deleted", hardDel.data.deleted === true && hardDel.data.archived === false);

  await Purchase.create({ shopId: shopIdA, supplierId: sharmaId, createdBy: regA.data.user._id, items: [{ productId: prodA1._id, quantity: 5, costPrice: 70 }] });
  const archived = await expectStatus("Owner archives supplier with purchase history", 200, "DELETE", `/api/suppliers/${sharmaId}`, { auth: authA });
  report("  archived instead of deleted", archived.data.deleted === false && archived.data.archived === true);
  const prodAfterArchive = await Product.findById(prodA1._id).lean();
  report("  associated product unlinked on archive", prodAfterArchive.supplierId === undefined);
  await expectStatus("Staff cannot restore supplier", 403, "POST", `/api/suppliers/${sharmaId}/restore`, { auth: authStaff });
  const restored = await expectStatus("Owner restores archived supplier", 200, "POST", `/api/suppliers/${sharmaId}/restore`, { auth: authA });
  report("  Sharma is active again", restored.data.supplier.isActive === true);

  // Cross-shop isolation
  const listB = await expectStatus("Shop B sees empty supplier list", 200, "GET", "/api/suppliers", { auth: authB });
  report("  zero suppliers for Shop B", listB.data.suppliers.length === 0);
  await expectStatus("Shop B cannot read Shop A's supplier", 404, "GET", `/api/suppliers/${sharmaId}`, { auth: authB });
  await expectStatus("Shop B cannot update Shop A's supplier", 404, "PATCH", `/api/suppliers/${sharmaId}`, { auth: authB, body: { name: "Hijacked" } });
  await expectStatus("Shop B cannot associate products to Shop A's supplier", 404, "POST", `/api/suppliers/${sharmaId}/products`, { auth: authB, body: { productIds: [String(prodB1._id)] } });
  await expectStatus("Shop B cannot delete Shop A's supplier", 404, "DELETE", `/api/suppliers/${sharmaId}`, { auth: authB });
} catch (error) {
  failed++;
  console.log("FAILED:", error.message);
} finally {
  try {
    const users = await User.find({ email: { $in: [emailA, emailB, emailStaff] } });
    const shopIds = users.map((u) => u.shopId);
    const purDel = await Purchase.deleteMany({ shopId: { $in: shopIds } });
    const supDel = await Supplier.deleteMany({ shopId: { $in: shopIds } });
    const pDel = await Product.deleteMany({ shopId: { $in: shopIds } });
    const sDel = await Shop.deleteMany({ _id: { $in: shopIds } });
    const uDel = await User.deleteMany({ _id: { $in: users.map((u) => u._id) } });
    console.log(`Test data removed: ${uDel.deletedCount} users, ${sDel.deletedCount} shops, ${pDel.deletedCount} products, ${supDel.deletedCount} suppliers, ${purDel.deletedCount} purchases`);
  } catch (error) {
    console.log("Could not remove test data:", error.message);
  }
  console.log(failed === 0 ? `\nAll ${passed} checks passed` : `\n${failed} FAILED, ${passed} passed`);
  server?.closeAllConnections();
  server?.close();
  await mongoose.disconnect();
  setTimeout(() => process.exit(0), 3000).unref();
}
