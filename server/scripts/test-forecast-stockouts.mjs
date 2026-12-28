import assert from 'node:assert/strict';
import test from 'node:test';

process.env.JWT_SECRET ||= 'test-jwt-secret-placeholder-at-least-32-chars';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/stocksaathi_test';

const {
  buildEndOfDayStockMap,
  buildHistoryWindow,
  buildProductHistory,
} = await import('../src/controllers/forecastController.js');

const makeDates = (start, end) => {
  const out = [];
  let cur = new Date(`${start}T00:00:00.000Z`);
  const last = new Date(`${end}T00:00:00.000Z`);
  while (cur <= last) {
    out.push(cur.toISOString().slice(0, 10));
    cur = new Date(cur.getTime() + 86400000);
  }
  return out;
};

test('mid-period stockout marks EOD stock 0, sets stock_available = endStock + qtySold, and leaves stockout days out of recentDailySales', () => {
  const win = buildHistoryWindow('2026-12-28', 90);
  const dates = makeDates('2026-12-20', win.lastCompletedDay);
  const batches = [
    {
      _id: 'b1',
      quantityReceived: 10,
      receivedAt: new Date('2026-12-20T04:00:00.000Z'),
      expiryDate: null,
    },
  ];
  const allocMap = new Map([
    ['b1', [{ day: '2026-12-20', quantity: 4 }, { day: '2026-12-21', quantity: 6 }]],
  ]);
  const eod = buildEndOfDayStockMap(batches, allocMap, dates);
  assert.equal(eod.get('2026-12-20'), 6);
  assert.equal(eod.get('2026-12-21'), 0);
  assert.equal(eod.get('2026-12-22'), 0);
  assert.equal(eod.get('2026-12-27'), 0);

  const dailyMap = new Map([['2026-12-20', 4], ['2026-12-21', 6]]);
  const row20 = { endStock: eod.get('2026-12-20'), stock_available: eod.get('2026-12-20') + (dailyMap.get('2026-12-20') ?? 0), is_stockout: eod.get('2026-12-20') <= 0 };
  const row21 = { endStock: eod.get('2026-12-21'), stock_available: eod.get('2026-12-21') + (dailyMap.get('2026-12-21') ?? 0), is_stockout: eod.get('2026-12-21') <= 0 };
  const row22 = { endStock: eod.get('2026-12-22'), stock_available: eod.get('2026-12-22') + (dailyMap.get('2026-12-22') ?? 0), is_stockout: eod.get('2026-12-22') <= 0 };
  assert.deepEqual(row20, { endStock: 6, stock_available: 10, is_stockout: false });
  assert.deepEqual(row21, { endStock: 0, stock_available: 6, is_stockout: true });
  assert.deepEqual(row22, { endStock: 0, stock_available: 0, is_stockout: true });

  const history = buildProductHistory({
    firstDay: '2026-12-20',
    startDateStr: win.startDateStr,
    lastCompletedDay: win.lastCompletedDay,
    lookbackDays: 90,
    dailyMap,
    eodStockMap: eod,
  });
  assert.equal(history.historyDays, 8);
  assert.equal(history.historyDates.length, 8);
  assert.deepEqual(history.recentDailySales, [4]);
});

test('restock flips product from stockout back to in-stock and includes post-restock days in recentDailySales', () => {
  const win = buildHistoryWindow('2026-12-28', 90);
  const dates = makeDates('2026-12-20', win.lastCompletedDay);
  const batches = [
    { _id: 'b1', quantityReceived: 5, receivedAt: new Date('2026-12-20T03:30:00.000Z'), expiryDate: null },
    { _id: 'b2', quantityReceived: 20, receivedAt: new Date('2026-12-24T05:00:00.000Z'), expiryDate: null },
  ];
  const allocMap = new Map([
    ['b1', [{ day: '2026-12-21', quantity: 5 }]],
    ['b2', [{ day: '2026-12-24', quantity: 3 }, { day: '2026-12-26', quantity: 2 }]],
  ]);
  const eod = buildEndOfDayStockMap(batches, allocMap, dates);
  assert.equal(eod.get('2026-12-20'), 5);
  assert.equal(eod.get('2026-12-21'), 0);
  assert.equal(eod.get('2026-12-22'), 0);
  assert.equal(eod.get('2026-12-23'), 0);
  assert.equal(eod.get('2026-12-24'), 17);
  assert.equal(eod.get('2026-12-25'), 17);
  assert.equal(eod.get('2026-12-26'), 15);
  assert.equal(eod.get('2026-12-27'), 15);

  const history = buildProductHistory({
    firstDay: '2026-12-20',
    startDateStr: win.startDateStr,
    lastCompletedDay: win.lastCompletedDay,
    lookbackDays: 90,
    dailyMap: new Map([['2026-12-21', 5], ['2026-12-24', 3], ['2026-12-26', 2]]),
    eodStockMap: eod,
  });
  assert.equal(history.historyDays, 8);
  assert.deepEqual(history.recentDailySales, [0, 3, 0, 2, 0]);
});

test('expired batch stays usable on its expiryDate and drops to 0 the next day', () => {
  const win = buildHistoryWindow('2026-12-28', 90);
  const dates = makeDates('2026-12-20', win.lastCompletedDay);
  const batches = [
    { _id: 'b_exp', quantityReceived: 12, receivedAt: new Date('2026-12-20T04:00:00.000Z'), expiryDate: new Date('2026-12-23T00:00:00.000Z') },
    { _id: 'b_fresh', quantityReceived: 8, receivedAt: new Date('2026-12-25T04:00:00.000Z'), expiryDate: new Date('2027-02-01T00:00:00.000Z') },
  ];
  const eod = buildEndOfDayStockMap(batches, new Map([['b_exp', [{ day: '2026-12-21', quantity: 2 }]]]), dates);
  assert.equal(eod.get('2026-12-20'), 12);
  assert.equal(eod.get('2026-12-21'), 10);
  assert.equal(eod.get('2026-12-22'), 10);
  assert.equal(eod.get('2026-12-23'), 10);
  assert.equal(eod.get('2026-12-24'), 0);
  assert.equal(eod.get('2026-12-25'), 8);
  assert.equal(eod.get('2026-12-27'), 8);
});

test('cancelled sales are excluded from both dailyMap and batch allocations so stock stays intact', () => {
  const win = buildHistoryWindow('2026-12-28', 90);
  const dates = makeDates('2026-12-20', win.lastCompletedDay);
  const batches = [{ _id: 'b1', quantityReceived: 10, receivedAt: new Date('2026-12-20T04:00:00.000Z'), expiryDate: null }];
  const sales = [
    { status: 'completed', day: '2026-12-21', batchId: 'b1', quantity: 3 },
    { status: 'cancelled', day: '2026-12-22', batchId: 'b1', quantity: 7 },
    { status: 'completed', day: '2026-12-24', batchId: 'b1', quantity: 2 },
  ];
  const dailyMap = new Map();
  const allocMap = new Map();
  for (const s of sales) {
    if (s.status !== 'completed') continue;
    dailyMap.set(s.day, (dailyMap.get(s.day) ?? 0) + s.quantity);
    if (!allocMap.has(s.batchId)) allocMap.set(s.batchId, []);
    allocMap.get(s.batchId).push({ day: s.day, quantity: s.quantity });
  }
  const eod = buildEndOfDayStockMap(batches, allocMap, dates);
  assert.equal(eod.get('2026-12-21'), 7);
  assert.equal(eod.get('2026-12-22'), 7);
  assert.equal(eod.get('2026-12-23'), 7);
  assert.equal(eod.get('2026-12-24'), 5);
  assert.equal(eod.get('2026-12-27'), 5);

  const history = buildProductHistory({
    firstDay: '2026-12-20',
    startDateStr: win.startDateStr,
    lastCompletedDay: win.lastCompletedDay,
    lookbackDays: 90,
    dailyMap,
    eodStockMap: eod,
  });
  assert.deepEqual(history.recentDailySales, [0, 3, 0, 0, 2, 0, 0, 0]);
});

test('mostly out-of-stock product keeps calendar historyDays and returns only its in-stock days in recentDailySales', () => {
  const win = buildHistoryWindow('2026-12-28', 90);
  const dates = makeDates('2026-12-08', win.lastCompletedDay);
  const batches = [{ _id: 'b1', quantityReceived: 10, receivedAt: new Date('2026-12-08T04:00:00.000Z'), expiryDate: null }];
  const allocMap = new Map([['b1', [{ day: '2026-12-09', quantity: 4 }, { day: '2026-12-10', quantity: 6 }]]]);
  const eod = buildEndOfDayStockMap(batches, allocMap, dates);
  const history = buildProductHistory({
    firstDay: '2026-12-08',
    startDateStr: win.startDateStr,
    lastCompletedDay: win.lastCompletedDay,
    lookbackDays: 90,
    dailyMap: new Map([['2026-12-09', 4], ['2026-12-10', 6]]),
    eodStockMap: eod,
  });
  assert.equal(history.historyDays, 20);
  assert.equal(history.historyDates.length, 20);
  assert.deepEqual(history.recentDailySales, [0, 4]);
});

test('pre-lookback batch and pre-lookback allocations are deducted accurately at seriesStart', () => {
  const win = buildHistoryWindow('2026-12-28', 90);
  const dates = makeDates(win.startDateStr, win.lastCompletedDay);
  const batches = [{ _id: 'b_old', quantityReceived: 50, receivedAt: new Date('2026-07-01T04:00:00.000Z'), expiryDate: null }];
  const allocMap = new Map([['b_old', [{ day: '2026-08-15', quantity: 30 }, { day: '2026-09-29', quantity: 5 }, { day: '2026-10-05', quantity: 15 }]]]);
  const eod = buildEndOfDayStockMap(batches, allocMap, dates);
  assert.equal(eod.get('2026-09-29'), 15);
  assert.equal(eod.get('2026-10-04'), 15);
  assert.equal(eod.get('2026-10-05'), 0);
  assert.equal(eod.get('2026-12-27'), 0);
});
