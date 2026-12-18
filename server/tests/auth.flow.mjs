// Manual check of the whole auth flow over real HTTP.
// It starts the app on a spare port, registers a temporary user in the database
// that MONGODB_URI points to, tries every login and token case, then deletes the
// user and shop again.
// Run it from the server folder:
//   node tests/auth.flow.mjs 2>&1 | grep -v -E '(GET|POST) /api/.* ms - '
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { connectDB } from "../src/config/db.js";
import User from "../src/models/User.js";
import Shop from "../src/models/Shop.js";

if (env.nodeEnv === "production") throw new Error("Refusing to create test data in a production database");

const email = "http-test-" + Date.now() + "@example.com";
let server;
let base;

const send = async (label, method, path, { body, auth } = {}) => {
  const headers = { "Content-Type": "application/json" };
  if (auth) headers.Authorization = auth;
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json();
  const fields = data.errors ? "[" + data.errors.map((e) => e.field).join(", ") + "]" : "";
  console.log(label.padEnd(34), res.status, data.message ?? "ok", fields);
  return data;
};

try {
  await connectDB();
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://localhost:" + server.address().port;

  await send("Health check", "GET", "/api/health");
  await send("Register with bad data", "POST", "/api/auth/register", { body: { name: "A", email: "nope", password: "short" } });
  await send("Register", "POST", "/api/auth/register", { body: { name: "Asha Rao", email, password: "secret123", shopName: "Http Test Store", role: "staff" } });
  await send("Register same email again", "POST", "/api/auth/register", { body: { name: "Asha Rao", email: email.toUpperCase(), password: "secret123", shopName: "Another Store" } });
  const stored = await User.findOne({ email });
  console.log("Extra field role ignored:", stored.role === "owner" ? "yes" : "NO (role is " + stored.role + ")");

  await send("Login wrong password", "POST", "/api/auth/login", { body: { email, password: "wrong-password1" } });
  const loggedIn = await send("Login", "POST", "/api/auth/login", { body: { email, password: "secret123" } });
  const token = loggedIn.token;

  await send("Me without a token", "GET", "/api/auth/me");
  await send("Me with the wrong header type", "GET", "/api/auth/me", { auth: "Basic abc123" });
  await send("Me with a garbage token", "GET", "/api/auth/me", { auth: "Bearer abc.def.ghi" });
  const expired = jwt.sign({ sub: String(stored._id), exp: Math.floor(Date.now() / 1000) - 10 }, env.jwtSecret);
  await send("Me with an expired token", "GET", "/api/auth/me", { auth: "Bearer " + expired });
  const forged = jwt.sign({ sub: String(stored._id) }, "x".repeat(40));
  await send("Me with a forged token", "GET", "/api/auth/me", { auth: "Bearer " + forged });
  const profile = await send("Me with the real token", "GET", "/api/auth/me", { auth: "Bearer " + token });
  console.log("  returned:", profile.user?.name, "/", profile.shop?.name, "| hash hidden:", !("passwordHash" in (profile.user || {})));

  await User.updateOne({ email }, { isActive: false });
  await send("Me after account deactivated", "GET", "/api/auth/me", { auth: "Bearer " + token });
  await send("Login after account deactivated", "POST", "/api/auth/login", { body: { email, password: "secret123" } });
} catch (error) {
  console.log("FAILED:", error.message);
} finally {
  try {
    const leftover = await User.findOne({ email });
    if (leftover) await Shop.deleteOne({ _id: leftover.shopId });
    const removed = await User.deleteMany({ email });
    console.log("Test data removed:", removed.deletedCount, "user and its shop");
  } catch (error) {
    console.log("Could not remove test data:", error.message);
  }
  server?.closeAllConnections();
  server?.close();
  await mongoose.disconnect();
  setTimeout(() => process.exit(0), 3000).unref();
}
