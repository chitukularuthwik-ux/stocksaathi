import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import Batch from '../src/models/Batch.js';
import Forecast from '../src/models/Forecast.js';
import Notification from '../src/models/Notification.js';
import Product from '../src/models/Product.js';
import Purchase from '../src/models/Purchase.js';
import Sale from '../src/models/Sale.js';
import Shop from '../src/models/Shop.js';
import Supplier from '../src/models/Supplier.js';
import User from '../src/models/User.js';

const BASE = process.env.E2E_API_URL || 'http://localhost:5001/api';
const runId = Date.now();
const todayIST = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

const addDaysIST = (dateStr, days) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0)).toISOString().slice(0, 10);
};

const api = async (path, { method = 'GET', token, body } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
};

const results = [];
const record = (id, desc, expected, actual, pass) => {
  results.push({ id, desc, expected, actual, status: pass ? 'PASS' : 'FAIL' });
};

await connectDB();

const shopIds = [];
const userIds = [];

try {
  const emailA = `e2e-a-${runId}@example.com`;
  const emailB = `e2e-b-${runId}@example.com`;
  const password = 'TestPassword1';

  const regA = await api('/auth/register', {
    method: 'POST',
    body: {
      name: 'E2E Owner A',
      email: emailA,
      password,
      shopName: `E2E Store A ${runId}`,
    },
  });
  const tokenA = regA.data?.token;
  const userA = regA.data?.user;
  const shopA = regA.data?.shop;
  if (userA?._id) userIds.push(userA._id);
  if (shopA?._id) shopIds.push(shopA._id);

  record(
    'TC-01',
    'Register a shopkeeper',
    'HTTP 201 with token, user, and shop created',
    `HTTP ${regA.status}, token=${Boolean(tokenA)}, shop=${Boolean(shopA?._id)}`,
    regA.status === 201 && Boolean(tokenA && userA?._id && shopA?._id)
  );

  const getShop = await api('/shop', { token: tokenA });
  const patchShop = await api('/shop', {
    method: 'PATCH',
    token: tokenA,
    body: {
      phone: '9876543210',
      address: { city: 'Hyderabad', state: 'Telangana', pincode: '500001' },
    },
  });
  record(
    'TC-02',
    'Verify and update created shop',
    'GET 200 and PATCH 200 persist city Hyderabad',
    `GET ${getShop.status}, PATCH ${patchShop.status}, city=${patchShop.data?.shop?.address?.city}`,
    getShop.status === 200 &&
      patchShop.status === 200 &&
      patchShop.data?.shop?.address?.city === 'Hyderabad'
  );

  const milkRes = await api('/products', {
    method: 'POST',
    token: tokenA,
    body: {
      name: `E2E Milk ${runId}`,
      sku: `MILK-${runId}`,
      category: 'Dairy',
      unit: 'pcs',
      sellingPrice: 35,
      costPrice: 28,
      reorderLevel: 15,
      trackExpiry: true,
      openingStock: {
        quantity: 8,
        costPrice: 28,
        expiryDate: addDaysIST(todayIST, 3),
        batchNumber: 'MK-EXP3',
      },
    },
  });
  const oilRes = await api('/products', {
    method: 'POST',
    token: tokenA,
    body: {
      name: `E2E Oil ${runId}`,
      sku: `OIL-${runId}`,
      category: 'Staples',
      unit: 'pcs',
      sellingPrice: 120,
      costPrice: 95,
      reorderLevel: 5,
      trackExpiry: false,
      openingStock: {
        quantity: 10,
        costPrice: 95,
        batchNumber: 'OIL-OPEN',
      },
    },
  });
  const breadRes = await api('/products', {
    method: 'POST',
    token: tokenA,
    body: {
      name: `E2E Bread ${runId}`,
      sku: `BRD-${runId}`,
      category: 'Bakery',
      unit: 'pcs',
      sellingPrice: 40,
      costPrice: 30,
      reorderLevel: 5,
      trackExpiry: false,
    },
  });

  const milkId = milkRes.data?.product?._id ?? milkRes.data?._id;
  const oilId = oilRes.data?.product?._id ?? oilRes.data?._id;
  const breadId = breadRes.data?.product?._id ?? breadRes.data?._id;
  record(
    'TC-03',
    'Add products (normal, expiry-tracked, and bread)',
    'All 3 POST /products return HTTP 201 with IDs',
    `milk=${milkRes.status}, oil=${oilRes.status}, bread=${breadRes.status}`,
    milkRes.status === 201 && oilRes.status === 201 && breadRes.status === 201 && Boolean(milkId && oilId && breadId)
  );

  const supRes = await api('/suppliers', {
    method: 'POST',
    token: tokenA,
    body: {
      name: `E2E Distributor ${runId}`,
      phone: '9876501234',
      leadTimeDays: 2,
    },
  });
  const supId = supRes.data?.supplier?._id ?? supRes.data?._id;
  const assocRes = await api(`/suppliers/${supId}/products`, {
    method: 'POST',
    token: tokenA,
    body: { productIds: [oilId, milkId] },
  });
  record(
    'TC-04',
    'Add supplier and associate products',
    'POST supplier 201 and associate products 200',
    `create=${supRes.status}, associate=${assocRes.status}`,
    supRes.status === 201 && assocRes.status === 200 && Boolean(supId)
  );

  const purRes = await api('/purchases', {
    method: 'POST',
    token: tokenA,
    body: {
      supplierId: supId,
      invoiceNumber: `INV-${runId}`,
      items: [
        {
          productId: oilId,
          quantity: 10,
          costPrice: 96,
          batchNumber: 'OIL-PUR1',
        },
      ],
    },
  });
  const purId = purRes.data?.purchase?._id ?? purRes.data?._id;
  const oilAfterPur = await api(`/products/${oilId}`, { token: tokenA });
  const oilStockAfterPur = oilAfterPur.data?.product?.stockQuantity;
  record(
    'TC-05',
    'Record a purchase and increase inventory',
    'POST purchase 201 and Oil stock becomes 20',
    `purchase=${purRes.status}, oilStock=${oilStockAfterPur}`,
    purRes.status === 201 && oilStockAfterPur === 20
  );

  const batchRes = await api(`/products/${milkId}/batches`, {
    method: 'POST',
    token: tokenA,
    body: {
      quantity: 2,
      costPrice: 29,
      expiryDate: addDaysIST(todayIST, 5),
      batchNumber: 'MK-EXP5',
    },
  });
  const milkAfterBatch = await api(`/products/${milkId}`, { token: tokenA });
  const milkStockAfterBatch = milkAfterBatch.data?.product?.stockQuantity;
  record(
    'TC-06',
    'Add product batch with expiry date',
    'POST batch 201 and Milk stock becomes 10',
    `batch=${batchRes.status}, milkStock=${milkStockAfterBatch}`,
    batchRes.status === 201 && milkStockAfterBatch === 10
  );

  const expiredBatch = await Batch.create({
    shopId: shopA._id,
    productId: breadId,
    batchNumber: 'BRD-OLD',
    quantityReceived: 5,
    quantityRemaining: 5,
    costPrice: 30,
    expiryDate: new Date(`${addDaysIST(todayIST, -2)}T00:00:00.000Z`),
    receivedAt: new Date(Date.now() - 30 * 86400000),
  });
  await Product.updateOne({ _id: breadId, shopId: shopA._id }, { $set: { stockQuantity: 5 } });

  const saleRes = await api('/sales', {
    method: 'POST',
    token: tokenA,
    body: {
      items: [{ productId: oilId, quantity: 4, unitPrice: 120 }],
      paymentMethod: 'upi',
    },
  });
  const saleId = saleRes.data?.sale?._id ?? saleRes.data?._id;
  record(
    'TC-07',
    'Record a valid sale (FEFO)',
    'POST /sales 201 with totalAmount 480',
    `status=${saleRes.status}, totalAmount=${saleRes.data?.sale?.totalAmount}`,
    saleRes.status === 201 && saleRes.data?.sale?.totalAmount === 480
  );

  const oilAfterSale = await api(`/products/${oilId}`, { token: tokenA });
  const oilStockAfterSale = oilAfterSale.data?.product?.stockQuantity;
  record(
    'TC-08',
    'Verify inventory reduction after sale',
    'Oil stock reduced from 20 to 16',
    `oilStock=${oilStockAfterSale}`,
    oilStockAfterSale === 16
  );

  const syncRes = await api('/notifications/sync', { method: 'POST', token: tokenA });
  const notesRes = await api('/notifications', { token: tokenA });
  const notes = notesRes.data?.notifications || [];
  const hasLowStock = notes.some(
    (n) => n.type === 'low_stock' && n.status === 'active' && String(n.productId?._id ?? n.productId) === String(milkId)
  );
  record(
    'TC-09',
    'Check low-stock alerts',
    'Active low_stock alert generated for Milk (10 <= 15)',
    `sync=${syncRes.status}, list=${notesRes.status}, hasLowStock=${hasLowStock}`,
    syncRes.status === 200 && notesRes.status === 200 && hasLowStock
  );

  const has3dOr7d = notes.some(
    (n) => n.type === 'expiring_soon' && n.status === 'active' && String(n.productId?._id ?? n.productId) === String(milkId)
  );
  const hasExpired = notes.some(
    (n) => n.type === 'expired' && n.status === 'active' && String(n.batchId?._id ?? n.batchId) === String(expiredBatch._id)
  );
  record(
    'TC-10',
    'Check expiry alerts (expiring soon + expired)',
    'Active expiring_soon alert for Milk and expired alert for Bread',
    `hasExpiringSoon=${has3dOr7d}, hasExpired=${hasExpired}`,
    has3dOr7d && hasExpired
  );

  const mlHealth = await api('/forecasts/health', { token: tokenA });
  const genForecast = await api('/forecasts/generate', {
    method: 'POST',
    token: tokenA,
    body: { horizonDays: 7 },
  });
  record(
    'TC-11',
    'Request AI demand forecasts',
    'Health 200 and generate 200/201 from ML service',
    `health=${mlHealth.status} (${mlHealth.data?.ml?.status ?? mlHealth.data?.status ?? 'n/a'}), generate=${genForecast.status}`,
    mlHealth.status === 200 && [200, 201].includes(genForecast.status)
  );

  const listForecasts = await api('/forecasts', { token: tokenA });
  const forecastList = listForecasts.data?.forecasts ?? [];
  const hasForecastShape =
    listForecasts.status === 200 &&
    Array.isArray(forecastList) &&
    (forecastList.length === 0 ||
      forecastList.every((f) => 'recommendedReorderQty' in f || 'status' in f || 'predictedDemand' in f));
  record(
    'TC-12',
    'Retrieve reorder recommendations / forecasts',
    'GET /forecasts 200 returning forecast records array',
    `status=${listForecasts.status}, count=${forecastList.length}`,
    hasForecastShape
  );

  const daily = await api(`/sales/summary/daily?date=${todayIST}`, { token: tokenA });
  const monthly = await api(`/sales/summary/monthly?month=${todayIST.slice(0, 7)}`, { token: tokenA });
  const rev = daily.data?.summary?.revenue;
  const count = daily.data?.summary?.salesCount;
  record(
    'TC-13',
    'View dashboard analytics (daily + monthly IST)',
    'Daily revenue=480, salesCount=1, monthly HTTP 200',
    `daily=${daily.status} (rev=${rev}, count=${count}), monthly=${monthly.status}`,
    daily.status === 200 && monthly.status === 200 && rev === 480 && count === 1
  );

  const badLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: emailA, password: 'WrongPassword99' },
  });
  record(
    'TC-14',
    'Reject invalid login credentials',
    'HTTP 401 without token',
    `HTTP ${badLogin.status}, token=${Boolean(badLogin.data?.token)}`,
    badLogin.status === 401 && !badLogin.data?.token
  );

  const noAuthProd = await api('/products');
  const badAuthNotif = await api('/notifications', { token: 'invalid.jwt.token' });
  const noAuthSale = await api('/sales', {
    method: 'POST',
    body: { items: [{ productId: oilId, quantity: 1 }] },
  });
  record(
    'TC-15',
    'Block unauthorized access',
    'All 3 requests return HTTP 401',
    `products=${noAuthProd.status}, notifications=${badAuthNotif.status}, sale=${noAuthSale.status}`,
    noAuthProd.status === 401 && badAuthNotif.status === 401 && noAuthSale.status === 401
  );

  const negSale = await api('/sales', {
    method: 'POST',
    token: tokenA,
    body: { items: [{ productId: oilId, quantity: -2 }] },
  });
  const negPur = await api('/purchases', {
    method: 'POST',
    token: tokenA,
    body: { supplierId: supId, items: [{ productId: oilId, quantity: -5, costPrice: 90 }] },
  });
  record(
    'TC-16',
    'Reject negative quantities on sale and purchase',
    'Both return HTTP 400 validation error',
    `negSale=${negSale.status}, negPur=${negPur.status}`,
    negSale.status === 400 && negPur.status === 400
  );

  const lowStockSale = await api('/sales', {
    method: 'POST',
    token: tokenA,
    body: { items: [{ productId: oilId, quantity: 999 }] },
  });
  record(
    'TC-17',
    'Block sale exceeding available inventory',
    'HTTP 409 insufficient stock',
    `HTTP ${lowStockSale.status} (${lowStockSale.data?.message ?? ''})`,
    lowStockSale.status === 409
  );

  const expSale = await api('/sales', {
    method: 'POST',
    token: tokenA,
    body: { items: [{ productId: breadId, quantity: 1 }] },
  });
  record(
    'TC-18',
    'Block normal sale of expired product batch',
    'HTTP 409 insufficient non-expired stock',
    `HTTP ${expSale.status} (${expSale.data?.message ?? ''})`,
    expSale.status === 409
  );

  const dupEmail = await api('/auth/register', {
    method: 'POST',
    body: { name: 'Dup User', email: emailA, password, shopName: 'Dup Shop' },
  });
  const dupSku = await api('/products', {
    method: 'POST',
    token: tokenA,
    body: { name: `Dup Oil ${runId}`, sku: `OIL-${runId}`, unit: 'pcs', sellingPrice: 100 },
  });
  const dupSaleLines = await api('/sales', {
    method: 'POST',
    token: tokenA,
    body: {
      items: [
        { productId: oilId, quantity: 1 },
        { productId: oilId, quantity: 1 },
      ],
    },
  });
  const cancel1 = await api(`/sales/${saleId}/cancel`, { method: 'POST', token: tokenA });
  const cancel2 = await api(`/sales/${saleId}/cancel`, { method: 'POST', token: tokenA });
  record(
    'TC-19',
    'Prevent duplicate accounts, SKUs, sale lines, and double-cancels',
    'dupEmail=409, dupSku=409, dupSaleLines=400, cancel1=200, cancel2=409',
    `dupEmail=${dupEmail.status}, dupSku=${dupSku.status}, dupLines=${dupSaleLines.status}, cancel1=${cancel1.status}, cancel2=${cancel2.status}`,
    dupEmail.status === 409 &&
      dupSku.status === 409 &&
      dupSaleLines.status === 400 &&
      cancel1.status === 200 &&
      cancel2.status === 409
  );

  const regB = await api('/auth/register', {
    method: 'POST',
    body: {
      name: 'E2E Owner B',
      email: emailB,
      password,
      shopName: `E2E Store B ${runId}`,
    },
  });
  const tokenB = regB.data?.token;
  if (regB.data?.user?._id) userIds.push(regB.data.user._id);
  if (regB.data?.shop?._id) shopIds.push(regB.data.shop._id);

  const noteAId = notes[0]?._id;
  const xProdGet = await api(`/products/${oilId}`, { token: tokenB });
  const xProdPatch = await api(`/products/${oilId}`, { method: 'PATCH', token: tokenB, body: { name: 'Hacked Name' } });
  const xProdDel = await api(`/products/${oilId}`, { method: 'DELETE', token: tokenB });
  const xSupGet = await api(`/suppliers/${supId}`, { token: tokenB });
  const xSaleGet = await api(`/sales/${saleId}`, { token: tokenB });
  const xPurGet = await api(`/purchases/${purId}`, { token: tokenB });
  const xNoteRead = noteAId
    ? await api(`/notifications/${noteAId}/read`, { method: 'PATCH', token: tokenB })
    : { status: 404 };
  const xProdList = await api('/products', { token: tokenB });
  const leaked = (xProdList.data?.products || []).some((p) => String(p._id) === String(oilId));

  record(
    'TC-20',
    'Block cross-shop data access (Shop B -> Shop A)',
    'All direct IDs return 404 and Shop B list leaks 0 Shop A items',
    `prodGet=${xProdGet.status}, prodPatch=${xProdPatch.status}, prodDel=${xProdDel.status}, sup=${xSupGet.status}, sale=${xSaleGet.status}, pur=${xPurGet.status}, note=${xNoteRead.status}, leaked=${leaked}`,
    xProdGet.status === 404 &&
      xProdPatch.status === 404 &&
      xProdDel.status === 404 &&
      xSupGet.status === 404 &&
      xSaleGet.status === 404 &&
      xPurGet.status === 404 &&
      xNoteRead.status === 404 &&
      !leaked
  );

  console.log('\n| ID | Test Description | Expected Result | Actual Result | Status |');
  console.log('|---|---|---|---|---|');
  for (const r of results) {
    console.log(`| ${r.id} | ${r.desc} | ${r.expected} | ${r.actual} | ${r.status} |`);
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed out of ${results.length}`);
  if (failed > 0) process.exitCode = 1;
} finally {
  if (shopIds.length > 0) {
    await Promise.all([
      Notification.deleteMany({ shopId: { $in: shopIds } }),
      Forecast.deleteMany({ shopId: { $in: shopIds } }),
      Sale.deleteMany({ shopId: { $in: shopIds } }),
      Purchase.deleteMany({ shopId: { $in: shopIds } }),
      Batch.deleteMany({ shopId: { $in: shopIds } }),
      Product.deleteMany({ shopId: { $in: shopIds } }),
      Supplier.deleteMany({ shopId: { $in: shopIds } }),
      Shop.deleteMany({ _id: { $in: shopIds } }),
    ]);
  }
  if (userIds.length > 0) {
    await User.deleteMany({ _id: { $in: userIds } });
  }
  await mongoose.disconnect();
}
