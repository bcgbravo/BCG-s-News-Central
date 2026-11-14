const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchSource } = require('../collector/fetch');
const { getHoroscopes } = require('../collector/horoscope');

const RSS = '<rss><channel><item><title>Hello world story</title><link>https://x/1</link></item></channel></rss>';
const src = { name: 'X', url: 'https://feed', lang: 'en', type: 'news' };
const fakeFetch = (status, body) => async () => ({ ok: status === 200, status, text: async () => body, json: async () => JSON.parse(body) });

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
  const flaky = async () => { calls++; if (calls === 1) throw new Error('fetch failed'); return { ok: true, status: 200, text: async () => RSS }; };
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
  const f = async () => { n++; return { ok: false, status: 503, text: async () => '' }; };
  await fetchSource(src, { fetchImpl: f, retryDelayMs: 0 });
  assert.equal(n, 1);
});
