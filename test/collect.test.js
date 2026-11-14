const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run } = require('../collector/collect');

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-'));
  fs.mkdirSync(path.join(root, 'collector'));
  fs.copyFileSync(path.join(__dirname, '..', 'collector', 'keywords.json'), path.join(root, 'collector', 'keywords.json'));
  fs.writeFileSync(path.join(root, 'sources.json'), JSON.stringify([
    { name: 'A', url: 'https://a', lang: 'en', type: 'news', topics: [], regions: [], enabled: true },
    { name: 'Off', url: 'https://off', lang: 'en', type: 'news', enabled: false },
  ]));
  return { root, dataDir: path.join(root, 'data') };
}
const NOW = new Date('2026-11-14T12:00:00Z');
const RSS = '<rss><channel><item><title>Oil prices jump on supply worries</title><link>https://a/1</link><pubDate>Sat, 14 Nov 2026 11:00:00 GMT</pubDate></item></channel></rss>';
const horoBody = JSON.stringify({ data: { horoscope: 'Fine.' } });
const bytes = s => { const b = Buffer.from(s, 'utf8'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const fetchOk = async url => ({ ok: true, status: 200, headers: { get: () => 'application/rss+xml' }, arrayBuffer: async () => bytes(RSS), text: async () => RSS, json: async () => JSON.parse(horoBody) });

test('writes news.json, news.js and state.json; skips disabled sources', async () => {
  const { root, dataDir } = setup();
  const res = await run({ root, dataDir, fetchImpl: fetchOk, now: NOW });
  assert.deepEqual(res, { written: true, okCount: 1, total: 1, stories: 1 });
  const data = JSON.parse(fs.readFileSync(path.join(dataDir, 'news.json'), 'utf8'));
  assert.equal(data.groups[0].title, 'Oil prices jump on supply worries');
  assert.equal(data.horoscope.signs.aries, 'Fine.');
  assert.ok(Array.isArray(data.markets.tiles));
  assert.ok(data.markets.errors.length > 0, 'fake feeds are not market data, so every tile reports an error');
  const js = fs.readFileSync(path.join(dataDir, 'news.js'), 'utf8');
  assert.ok(js.startsWith('window.NEWS = {'));
  const state = JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8'));
  assert.deepEqual(state.items.map(i => i.link), ['https://a/1']);
  assert.equal(state.items[0].firstSeen, NOW.toISOString());
});

test('keeps previous data when every source fails', async () => {
  const { root, dataDir } = setup();
  await run({ root, dataDir, fetchImpl: fetchOk, now: NOW });
  const before = fs.readFileSync(path.join(dataDir, 'news.json'), 'utf8');
  const res = await run({ root, dataDir, fetchImpl: async () => { throw new Error('offline'); }, now: NOW });
  assert.equal(res.written, false);
  assert.equal(fs.readFileSync(path.join(dataDir, 'news.json'), 'utf8'), before);
});
