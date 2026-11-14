const test = require('node:test');
const assert = require('node:assert/strict');
const { buildData } = require('../collector/build');

const NOW = new Date('2026-11-14T12:00:00Z');
const keywords = { topics: { tech: ['faa', 'outage'] }, regions: { us: ['faa'] } };
let n = 0;
const item = (outlet, title, published, type = 'news') => ({ id: 'i' + (++n), title, summary: 's', link: 'https://x/' + n, outlet, lang: 'en', type, published, topics: [], regions: [] });
const ok = (name, items, extra = {}) => ({ source: { name, type: items[0] ? items[0].type : 'news', ...extra }, ok: true, items, error: null });

test('builds labelled groups newest first with source report', () => {
  const results = [
    ok('BBC', [item('BBC', 'FAA outage grounds flights', '2026-11-14T09:00:00Z')]),
    ok('NPR', [item('NPR', 'FAA outage grounds US flights', '2026-11-14T10:00:00Z')]),
    ok('CNBC', [item('CNBC', 'Flights grounded by FAA outage', '2026-11-14T11:00:00Z')]),
    ok('Folha', [item('Folha', 'Petrobras sobe diesel', '2026-11-14T11:30:00Z')], { topics: ['oil'], regions: ['brazil'] }),
    { source: { name: 'Broken' }, ok: false, items: [], error: 'HTTP 500' },
  ];
  const { data, state } = buildData({ results, keywords, state: { trending: {} }, now: NOW, horoscope: null });
  assert.equal(data.updated, NOW.toISOString());
  assert.equal(data.groups.length, 2);
  const [petro, faa] = data.groups;
  assert.equal(petro.title, 'Petrobras sobe diesel');
  assert.equal(petro.label, 'single');
  assert.deepEqual(petro.topics, ['oil']);
  assert.deepEqual(petro.regions, ['brazil']);
  assert.equal(faa.label, 'confirmed');
  assert.equal(faa.outletCount, 3);
  assert.equal(faa.title, 'Flights grounded by FAA outage');
  assert.equal(faa.outlet, 'CNBC');
  assert.equal(faa.published, '2026-11-14T11:00:00Z');
  assert.ok(faa.topics.includes('tech'));
  assert.ok(faa.regions.includes('us'));
  assert.equal(faa.items[0].outlet, 'CNBC');
  assert.equal(faa.items[0].id, undefined);
  assert.deepEqual(data.sources.find(s => s.name === 'Broken'), { name: 'Broken', ok: false, count: 0, error: 'HTTP 500' });
  assert.deepEqual(data.sources.find(s => s.name === 'BBC'), { name: 'BBC', ok: true, count: 1, error: null });
  assert.deepEqual(state.trending, {});
  assert.equal(data.horoscope, null);
});

test('drops items older than 48 hours and repeated links', () => {
  const a = item('BBC', 'Old story about tariffs', '2026-11-12T11:00:00Z');
  const b = item('BBC', 'Fresh story about tariffs', '2026-11-14T11:00:00Z');
  const dup = { ...b, outlet: 'Copy', id: 'dup' };
  const { data } = buildData({ results: [ok('BBC', [a, b, dup])], keywords, state: { trending: {} }, now: NOW, horoscope: null });
  assert.equal(data.groups.length, 1);
  assert.equal(data.groups[0].items.length, 1);
  assert.equal(data.groups[0].title, 'Fresh story about tariffs');
});

test('social-only group uses newest item and passes horoscope through', () => {
  const h = { date: '2026-11-14', signs: { aries: 'Good day.' } };
  const results = [ok('Hacker News', [item('Hacker News', 'New open model released by lab', '2026-11-14T11:00:00Z', 'social')])];
  const { data, state } = buildData({ results, keywords, state: { trending: {} }, now: NOW, horoscope: h });
  assert.equal(data.groups[0].label, 'trending');
  assert.equal(data.groups[0].outlet, 'Hacker News');
  assert.ok(state.trending[data.groups[0].id]);
  assert.deepEqual(data.horoscope, h);
});
