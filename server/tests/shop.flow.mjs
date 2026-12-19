// Manual check of the shop module over real HTTP.
// It starts the app on a spare port, registers two temporary owners (A and B) in
// the database that MONGODB_URI points to, adds a temporary staff user to shop A,
// tries every shop route, then deletes everything it created.
// Run it from the server folder:
//   node tests/shop.flow.mjs 2>&1 | grep -v -E '(GET|POST|PATCH) /api/.* ms - '
import mongoose from "mongoose";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { connectDB } from "../src/config/db.js";
import User from "../src/models/User.js";
import Shop from "../src/models/Shop.js";
import { signToken } from "../src/utils/token.js";

if (env.nodeEnv === "production") throw new Error("Refusing to create test data in a production database");

const stamp = Date.now();
const emailA = "shop-test-" + stamp + "-a@example.com";
const emailB = "shop-test-" + stamp + "-b@example.com";
const emailStaff = "shop-test-" + stamp + "-staff@example.com";
let server;
let base;
let passed = 0;
let failed = 0;

const report = (label, ok, detail = "") => {
  if (ok) passed++;
  else failed++;
  console.log((ok ? "PASS  " : "FAIL  ") + label + (ok ? "" : "   <- " + detail));
};

const request = async (method, path, { body, auth, headers = {} } = {}) => {
  const all = { "Content-Type": "application/json", ...headers };
  if (auth) all.Authorization = auth;
  const res = await fetch(base + path, { method, headers: all, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json() };
};

// Sends a request, then checks the status and, if given, the message and the
// list of fields named in the error.
const expectStatus = async (label, expected, method, path, options = {}, extra = {}) => {
  const res = await request(method, path, options);
  const fields = (res.data.errors ?? []).map((e) => e.field).sort().join(",");
  let ok = res.status === expected;
  if (extra.message) ok = ok && res.data.message === extra.message;
  if (extra.fields) ok = ok && fields === [...extra.fields].sort().join(",");
  report(label, ok, "got " + res.status + ' "' + (res.data.message ?? "ok") + '" ' + fields);
  return res;
};

try {
  await connectDB();
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://localhost:" + server.address().port;

  // Two owners, each with a shop, and one staff member in shop A.
  const regA = await expectStatus("Register owner A", 201, "POST", "/api/auth/register", { body: { name: "Asha Rao", email: emailA, password: "secret123", shopName: "Shop Test A" } });
  const regB = await expectStatus("Register owner B", 201, "POST", "/api/auth/register", { body: { name: "Bala Rao", email: emailB, password: "secret123", shopName: "Shop Test B" } });
  const authA = "Bearer " + regA.data.token;
  const authB = "Bearer " + regB.data.token;
  const shopIdA = regA.data.shop._id;
  const shopIdB = regB.data.shop._id;
  const staff = await User.create({ shopId: shopIdA, name: "Staff Test", email: emailStaff, passwordHash: "not-a-real-hash", role: "staff" });
  const authStaff = "Bearer " + signToken(staff);

  // Logging in
  await expectStatus("Read shop without a token", 401, "GET", "/api/shop", {}, { message: "Please log in to continue" });
  await expectStatus("Update shop without a token", 401, "PATCH", "/api/shop", { body: { name: "No Token Store" } });
  await expectStatus("Read shop with a garbage token", 401, "GET", "/api/shop", { auth: "Bearer abc.def.ghi" });

  // Reading
  const read = await expectStatus("Owner A reads own shop", 200, "GET", "/api/shop", { auth: authA });
  report("  shows shop A and owner A", read.data.shop?.name === "Shop Test A" && read.data.owner?.email === emailA, JSON.stringify(read.data));
  report("  no password hash in the response", !JSON.stringify(read.data).includes("passwordHash"));
  report("  profile fields are not set yet", read.data.shop?.phone === undefined && read.data.shop?.businessType === undefined);

  // Updating the profile
  const profile = {
    name: "  Shop Test A Renamed ",
    phone: "+91 98765 43210",
    businessType: "General Store",
    address: { line: "12 MG Road", city: "Hyderabad", state: "Telangana", pincode: "500001" },
    owner: { name: "Asha R", phone: "091234 56780" },
  };
  const updated = await expectStatus("Owner A updates the full profile", 200, "PATCH", "/api/shop", { auth: authA, body: profile });
  report("  returned values are tidied", updated.data.shop?.name === "Shop Test A Renamed" && updated.data.shop?.phone === "9876543210" && updated.data.shop?.businessType === "general_store" && updated.data.owner?.phone === "9123456780", JSON.stringify(updated.data));

  const reread = await expectStatus("Owner A reads the shop again", 200, "GET", "/api/shop", { auth: authA });
  report("  saved profile comes back", reread.data.shop?.address?.city === "Hyderabad" && reread.data.shop?.phone === "9876543210" && reread.data.owner?.name === "Asha R", JSON.stringify(reread.data));
  const storedShop = await Shop.findById(shopIdA).lean();
  const storedOwner = await User.findById(regA.data.user._id).lean();
  report("  stored in the database (shop and owner)", storedShop.phone === "9876543210" && storedShop.address.pincode === "500001" && storedOwner.name === "Asha R" && storedOwner.phone === "9123456780");
  report("  owner email and shop settings untouched", storedOwner.email === emailA && storedShop.settings.expiryAlertDays === 30 && String(storedShop.ownerId) === String(regA.data.user._id));

  await expectStatus("Owner A changes only the city", 200, "PATCH", "/api/shop", { auth: authA, body: { address: { city: "Secunderabad" } } });
  const afterCity = await Shop.findById(shopIdA).lean();
  report("  other address fields and phone kept", afterCity.address.city === "Secunderabad" && afterCity.address.line === "12 MG Road" && afterCity.phone === "9876543210");

  await expectStatus("Owner A clears the phone", 200, "PATCH", "/api/shop", { auth: authA, body: { phone: "" } });
  const afterClear = await Shop.findById(shopIdA).lean();
  report("  phone removed from the database", !("phone" in afterClear), JSON.stringify(afterClear));

  // Bad data
  await expectStatus("Bad phone number", 400, "PATCH", "/api/shop", { auth: authA, body: { phone: "12345" } }, { message: "Validation failed", fields: ["phone"] });
  await expectStatus("Bad PIN code", 400, "PATCH", "/api/shop", { auth: authA, body: { address: { pincode: "012345" } } }, { fields: ["address.pincode"] });
  await expectStatus("Unknown business type", 400, "PATCH", "/api/shop", { auth: authA, body: { businessType: "spaceship" } }, { fields: ["businessType"] });
  await expectStatus("Shop name too short", 400, "PATCH", "/api/shop", { auth: authA, body: { name: "A" } }, { fields: ["name"] });
  await expectStatus("Owner name too short", 400, "PATCH", "/api/shop", { auth: authA, body: { owner: { name: "X" } } }, { fields: ["owner.name"] });
  await expectStatus("Empty body", 400, "PATCH", "/api/shop", { auth: authA, body: {} }, { fields: ["body"] });
  await expectStatus("Only unknown fields", 400, "PATCH", "/api/shop", { auth: authA, body: { shopId: String(shopIdB), isActive: false } }, { fields: ["body"] });
  await expectStatus("Several mistakes at once", 400, "PATCH", "/api/shop", { auth: authA, body: { name: "A", phone: "1", businessType: "x" } }, { fields: ["name", "phone", "businessType"] });
  const afterBad = await Shop.findById(shopIdA).lean();
  report("  nothing changed by the bad requests", afterBad.name === "Shop Test A Renamed" && afterBad.address.city === "Secunderabad" && afterBad.isActive === true);

  // Other shops
  const bBefore = JSON.stringify(await Shop.findById(shopIdB).lean());
  const bUserBefore = JSON.stringify(await User.findById(regB.data.user._id).lean());
  const sneaky = await expectStatus("Owner A sends B's ids in the body", 200, "PATCH", "/api/shop", { auth: authA, body: { name: "Shop Test A Again", shopId: String(shopIdB), ownerId: String(regB.data.user._id), _id: String(shopIdB) } });
  report("  the change landed on shop A", sneaky.data.shop?.name === "Shop Test A Again" && String(sneaky.data.shop?._id) === String(shopIdA) && String(sneaky.data.shop?.ownerId) === String(regA.data.user._id), JSON.stringify(sneaky.data));
  await expectStatus("Owner A reads /api/shop/<B's id>", 404, "GET", "/api/shop/" + shopIdB, { auth: authA });
  await expectStatus("Owner A patches /api/shop/<B's id>", 404, "PATCH", "/api/shop/" + shopIdB, { auth: authA, body: { name: "Hijacked" } });
  const withIds = await expectStatus("Owner A adds B's id to query and header", 200, "GET", "/api/shop?shopId=" + shopIdB, { auth: authA, headers: { "X-Shop-Id": String(shopIdB) } });
  report("  still returns A's own shop", String(withIds.data.shop?._id) === String(shopIdA), JSON.stringify(withIds.data.shop));
  report("  shop B and owner B were never touched", JSON.stringify(await Shop.findById(shopIdB).lean()) === bBefore && JSON.stringify(await User.findById(regB.data.user._id).lean()) === bUserBefore);
  const readB = await expectStatus("Owner B reads own shop", 200, "GET", "/api/shop", { auth: authB });
  report("  shows shop B and owner B", readB.data.shop?.name === "Shop Test B" && readB.data.owner?.email === emailB, JSON.stringify(readB.data));

  // Staff can look but not change
  const staffRead = await expectStatus("Staff reads the shop", 200, "GET", "/api/shop", { auth: authStaff });
  report("  it is shop A, with owner A's details", String(staffRead.data.shop?._id) === String(shopIdA) && staffRead.data.owner?.email === emailA, JSON.stringify(staffRead.data));
  const aBeforeStaff = JSON.stringify(await Shop.findById(shopIdA).lean());
  await expectStatus("Staff tries to update the shop", 403, "PATCH", "/api/shop", { auth: authStaff, body: { name: "Staff Rename" } }, { message: "You do not have permission to do this" });
  report("  shop A unchanged", JSON.stringify(await Shop.findById(shopIdA).lean()) === aBeforeStaff);
} catch (error) {
  failed++;
  console.log("FAILED:", error.message);
} finally {
  try {
    const users = await User.find({ email: { $in: [emailA, emailB, emailStaff] } });
    const shops = await Shop.deleteMany({ _id: { $in: users.map((user) => user.shopId) } });
    const removed = await User.deleteMany({ _id: { $in: users.map((user) => user._id) } });
    console.log("Test data removed: " + removed.deletedCount + " users and " + shops.deletedCount + " shops");
  } catch (error) {
    console.log("Could not remove test data:", error.message);
  }
  console.log(failed === 0 ? "\nAll " + passed + " checks passed" : "\n" + failed + " FAILED, " + passed + " passed");
  server?.closeAllConnections();
  server?.close();
  await mongoose.disconnect();
  setTimeout(() => process.exit(0), 3000).unref();
}
