const test = require('node:test');
const assert = require('node:assert/strict');
const { getMarkets, parseYahoo, parseFredCsv, yoySeries, QUOTES, WEEKLY, INFLATION } = require('../collector/markets');

const NOW = new Date('2026-11-14T12:00:00Z');

const yahooBody = closes => JSON.stringify({ chart: { result: [{
  meta: { regularMarketPrice: closes[closes.length - 1], regularMarketTime: 1794600000 },
  timestamp: closes.map((_, i) => 1794000000 + i * 86400),
  indicators: { quote: [{ close: closes }] },
}] } });

// Monthly index rising 0.25 % a month: 13 months -> about 3.04 % a year.
const monthlyCsv = (() => {
  const lines = ['observation_date,X'];
  for (let i = 0; i < 14; i++) {
    const d = new Date(Date.UTC(2025, 8 + i, 1)).toISOString().slice(0, 10);
    lines.push(`${d},${(100 * Math.pow(1.0025, i)).toFixed(3)}`);
  }
  return lines.join('\n');
})();
const weeklyCsv = 'observation_date,GASREGW\n2026-10-26,3.050\n2026-11-02,.\n2026-11-09,3.120';
const bcbBody = JSON.stringify([{ data: '01/09/2026', valor: '4.58' }, { data: '01/10/2026', valor: '4.63' }]);

function fakeFetch({ failYahoo = false, failSlow = false } = {}) {
  const calls = [];
  const fn = async url => {
    calls.push(url);
    const reply = (body, ok = true) => ({ ok, status: ok ? 200 : 500, text: async () => body, json: async () => JSON.parse(body) });
    if (url.includes('finance.yahoo.com')) return failYahoo ? reply('', false) : reply(yahooBody([10, null, 11, 12, 12.6]));
    if (failSlow) throw new Error('offline');
    if (url.includes('GASREGW') || url.includes('GASDESW')) return reply(weeklyCsv);
    if (url.includes('fredgraph')) return reply(monthlyCsv);
    if (url.includes('bcb.gov.br')) return reply(bcbBody);
    throw new Error('unexpected ' + url);
  };
  fn.calls = calls;
  return fn;
}

test('parseYahoo: value, change vs previous close, last 5 closes, nulls skipped', () => {
  const q = parseYahoo(JSON.parse(yahooBody([10, null, 11, 12, 12.6])));
  assert.equal(q.value, 12.6);
  assert.equal(q.prev, 12);
  assert.deepEqual(q.spark, [10, 11, 12, 12.6]);
});

test('parseFredCsv skips missing values', () => {
  assert.deepEqual(parseFredCsv(weeklyCsv), [['2026-10-26', 3.05], ['2026-11-09', 3.12]]);
});

test('yoySeries gives year-on-year percent for months that have a year-earlier value', () => {
  const yoy = yoySeries(parseFredCsv(monthlyCsv));
  assert.equal(yoy.length, 2);
  assert.equal(yoy[1][0], '2026-10-01');
  assert.ok(Math.abs(yoy[1][1] - 3.04) < 0.01);
});

test('getMarkets builds every tile with value, change and source link', async () => {
  const m = await getMarkets(null, NOW, fakeFetch());
  assert.equal(m.tiles.length, QUOTES.length + WEEKLY.length + INFLATION.length);
  assert.deepEqual(m.errors, []);
  const spx = m.tiles.find(t => t.id === 'spx');
  assert.equal(spx.value, 12.6);
  assert.ok(Math.abs(spx.changePct - 5) < 1e-9);
  assert.match(spx.link, /^https:\/\/finance\.yahoo\.com\/quote\//);
  const gas = m.tiles.find(t => t.id === 'gasoline');
  assert.equal(gas.value, 3.12);
  assert.ok(Math.abs(gas.change - 0.07) < 1e-9);
  assert.equal(gas.asOf, '2026-11-09');
  const br = m.tiles.find(t => t.id === 'cpi-br');
  assert.equal(br.value, 4.63);
  assert.ok(Math.abs(br.change - 0.05) < 1e-9);
  assert.equal(br.asOf, '2026-10-01');
  assert.equal(m.slowDate, '2026-11-14');
});

test('slow series are fetched once a day; quotes every run', async () => {
  const first = await getMarkets(null, NOW, fakeFetch());
  const f = fakeFetch();
  const second = await getMarkets(first, new Date('2026-11-14T18:00:00Z'), f);
  assert.ok(f.calls.every(u => u.includes('finance.yahoo.com')));
  assert.equal(second.tiles.find(t => t.id === 'cpi-us').value, first.tiles.find(t => t.id === 'cpi-us').value);
});

test('a failed source keeps the previous tile and is reported', async () => {
  const first = await getMarkets(null, NOW, fakeFetch());
  const m = await getMarkets(first, new Date('2026-11-15T12:00:00Z'), fakeFetch({ failYahoo: true, failSlow: true }));
  assert.equal(m.tiles.length, first.tiles.length);
  assert.equal(m.tiles.find(t => t.id === 'spx').stale, true);
  assert.ok(m.errors.length >= QUOTES.length);
  assert.match(m.errors[0], /S&P 500/);
});

test('with no previous data, failed tiles are left out', async () => {
  const m = await getMarkets(null, NOW, fakeFetch({ failYahoo: true }));
  assert.equal(m.tiles.length, WEEKLY.length + INFLATION.length);
});
