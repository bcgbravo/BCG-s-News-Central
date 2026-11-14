const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchSource } = require('../collector/fetch');
const { getHoroscopes } = require('../collector/horoscope');

const RSS = '<rss><channel><item><title>Hello world story</title><link>https://x/1</link></item></channel></rss>';
const src = { name: 'X', url: 'https://feed', lang: 'en', type: 'news' };
const fs = require('fs');
const path = require('path');
// Fake Response: body as bytes (string bodies are UTF-8), optional Content-Type.
const resp = (status, body, contentType = 'application/rss+xml') => {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
  return {
    ok: status === 200, status,
    headers: { get: k => (k.toLowerCase() === 'content-type' ? contentType : null) },
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length),
    text: async () => buf.toString('utf8'),
    json: async () => JSON.parse(buf.toString('utf8')),
  };
};
const fakeFetch = (status, body, contentType) => async () => resp(status, body, contentType);

test('fetchSource returns parsed items on success', async () => {
  const r = await fetchSource(src, { fetchImpl: fakeFetch(200, RSS) });
  assert.equal(r.ok, true);
  assert.equal(r.items.length, 1);
  assert.equal(r.source, src);
});

test('fetchSource reports HTTP errors without throwing', async () => {
  const r = await fetchSource(src, { fetchImpl: fakeFetch(503, '') });
  assert.deepEqual({ ok: r.ok, error: r.error, items: r.items }, { ok: false, error: 'HTTP 503', items: [] });
});

test('fetchSource reports bad XML and network errors', async () => {
  const bad = await fetchSource(src, { fetchImpl: fakeFetch(200, '<html></html>') });
  assert.equal(bad.error, 'Not an RSS or Atom feed');
  const net = await fetchSource(src, { fetchImpl: async () => { throw new Error('getaddrinfo ENOTFOUND feed'); } });
  assert.equal(net.ok, false);
  assert.match(net.error, /ENOTFOUND/);
});

test('getHoroscopes keeps today\'s data without fetching', async () => {
  const prev = { date: '2026-11-14', signs: { aries: 'x' } };
  const out = await getHoroscopes(prev, new Date('2026-11-14T20:00:00Z'), async () => { throw new Error('should not fetch'); });
  assert.equal(out, prev);
});

test('getHoroscopes fetches all 12 signs, falls back to previous on failure', async () => {
  const body = JSON.stringify({ data: { horoscope: 'Stars align.' } });
  const out = await getHoroscopes(null, new Date('2026-11-14T08:00:00Z'), fakeFetch(200, body));
  assert.equal(out.date, '2026-11-14');
  assert.equal(Object.keys(out.signs).length, 12);
  assert.equal(out.signs.leo, 'Stars align.');
  const prev = { date: '2026-11-13', signs: { aries: 'old' } };
  const kept = await getHoroscopes(prev, new Date('2026-11-14T08:00:00Z'), fakeFetch(500, ''));
  assert.equal(kept, prev);
});

test('fetchSource retries once on a network error', async () => {
  let calls = 0;
  const flaky = async () => { calls++; if (calls === 1) throw new Error('fetch failed'); return resp(200, RSS); };
  const r = await fetchSource(src, { fetchImpl: flaky, retryDelayMs: 0 });
  assert.equal(r.ok, true);
  assert.equal(calls, 2);
  let n = 0;
  const dead = async () => { n++; throw new Error('fetch failed'); };
  const d = await fetchSource(src, { fetchImpl: dead, retryDelayMs: 0 });
  assert.equal(d.ok, false);
  assert.equal(n, 2);
});

test('fetchSource does not retry HTTP errors', async () => {
  let n = 0;
  const f = async () => { n++; return resp(503, ''); };
  await fetchSource(src, { fetchImpl: f, retryDelayMs: 0 });
  assert.equal(n, 1);
});

const latin1 = fs.readFileSync(path.join(__dirname, 'fixtures', 'latin1-rss.xml'));

test('fetchSource decodes ISO-8859-1 using the XML declaration', async () => {
  const r = await fetchSource(src, { fetchImpl: fakeFetch(200, latin1, 'text/xml') });
  assert.equal(r.ok, true);
  assert.equal(r.items[0].title, 'Governo não muda plano econômico');
  assert.equal(r.items[0].summary, 'Ministro diz que não há mudança.');
  assert.ok(!r.items[0].title.includes('�'));
});

test('fetchSource prefers the Content-Type charset and defaults to UTF-8', async () => {
  const r = await fetchSource(src, { fetchImpl: fakeFetch(200, latin1, 'text/xml; charset=ISO-8859-1') });
  assert.equal(r.items[0].title, 'Governo não muda plano econômico');
  const utf = RSS.replace('Hello world story', 'Notícias de hoje');
  const u = await fetchSource(src, { fetchImpl: fakeFetch(200, utf, 'text/xml') });
  assert.equal(u.items[0].title, 'Notícias de hoje');
});
