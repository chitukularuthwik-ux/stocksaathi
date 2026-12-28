import assert from 'node:assert/strict';
import test from 'node:test';

// Provide placeholder env values so importing env.js via forecastController does not exit.
process.env.JWT_SECRET ||= 'test-jwt-secret-placeholder-at-least-32-chars';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/stocksaathi_test';

const { buildHistoryWindow, buildProductHistory } = await import(
  '../src/controllers/forecastController.js'
);

test('history window ends at yesterday (IST) and covers full lookbackDays', () => {
  const today = '2026-12-28';
  const win = buildHistoryWindow(today, 90);

  assert.equal(win.lastCompletedDay, '2026-12-27');
  assert.equal(win.startDateStr, '2026-09-29');
  assert.equal(win.startInstant.toISOString(), '2026-09-28T18:30:00.000Z');
  assert.equal(win.endInstant.toISOString(), '2026-12-27T18:30:00.000Z');

  const fullHistory = buildProductHistory({
    firstDay: '2026-01-01',
    startDateStr: win.startDateStr,
    lastCompletedDay: win.lastCompletedDay,
    lookbackDays: 90,
    dailyMap: new Map([
      ['2026-12-27', 5],
      ['2026-12-28', 99],
    ]),
  });

  assert.equal(fullHistory.historyDays, 90);
  assert.equal(fullHistory.historyDates.length, 90);
  assert.equal(fullHistory.historyDates[0], '2026-09-29');
  assert.equal(fullHistory.historyDates.at(-1), '2026-12-27');
  assert.equal(fullHistory.recentDailySales.length, 28);
  assert.equal(fullHistory.recentDailySales.at(-1), 5);
  assert.ok(!fullHistory.recentDailySales.includes(99));
});

test('product whose first sale is today has 0 history days and does not crash', () => {
  const win = buildHistoryWindow('2026-12-28', 90);
  const res = buildProductHistory({
    firstDay: '2026-12-28',
    startDateStr: win.startDateStr,
    lastCompletedDay: win.lastCompletedDay,
    lookbackDays: 90,
    dailyMap: new Map([['2026-12-28', 4]]),
  });

  assert.equal(res.historyDays, 0);
  assert.equal(res.seriesStart, null);
  assert.deepEqual(res.recentDailySales, []);
  assert.deepEqual(res.historyDates, []);
});

test('product with no sales has 0 history days', () => {
  const win = buildHistoryWindow('2026-12-28', 90);
  const res = buildProductHistory({
    firstDay: undefined,
    startDateStr: win.startDateStr,
    lastCompletedDay: win.lastCompletedDay,
    lookbackDays: 90,
    dailyMap: new Map(),
  });

  assert.equal(res.historyDays, 0);
  assert.equal(res.seriesStart, null);
  assert.deepEqual(res.recentDailySales, []);
  assert.deepEqual(res.historyDates, []);
});

test('product whose first sale was yesterday has 1 completed history day', () => {
  const win = buildHistoryWindow('2026-12-28', 90);
  const res = buildProductHistory({
    firstDay: '2026-12-27',
    startDateStr: win.startDateStr,
    lastCompletedDay: win.lastCompletedDay,
    lookbackDays: 90,
    dailyMap: new Map([
      ['2026-12-27', 7],
      ['2026-12-28', 2],
    ]),
  });

  assert.equal(res.historyDays, 1);
  assert.equal(res.seriesStart, '2026-12-27');
  assert.deepEqual(res.recentDailySales, [7]);
  assert.deepEqual(res.historyDates, ['2026-12-27']);
});

test('short history counts completed days only and excludes today', () => {
  const win = buildHistoryWindow('2026-12-28', 90);
  const res = buildProductHistory({
    firstDay: '2026-12-25',
    startDateStr: win.startDateStr,
    lastCompletedDay: win.lastCompletedDay,
    lookbackDays: 90,
    dailyMap: new Map([
      ['2026-12-25', 3],
      ['2026-12-27', 8],
      ['2026-12-28', 1],
    ]),
  });

  assert.equal(res.historyDays, 3);
  assert.deepEqual(res.historyDates, ['2026-12-25', '2026-12-26', '2026-12-27']);
  assert.deepEqual(res.recentDailySales, [3, 0, 8]);
});

test('month/year boundary in IST works cleanly', () => {
  const win = buildHistoryWindow('2027-01-01', 90);
  assert.equal(win.lastCompletedDay, '2026-12-31');
  assert.equal(win.startDateStr, '2026-10-03');
  assert.equal(win.endInstant.toISOString(), '2026-12-31T18:30:00.000Z');
});
