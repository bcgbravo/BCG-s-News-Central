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
    ok('Folha', [item('Folha', 'Petrobras sobe diesel', '2026-11-14T11:30:00Z')], { topics: ['oil'], regions: ['latam'] }),
    { source: { name: 'Broken' }, ok: false, items: [], error: 'HTTP 500' },
  ];
  const { data, state } = buildData({ results, keywords, state: { trending: {} }, now: NOW, horoscope: null });
  assert.equal(data.updated, NOW.toISOString());
  assert.equal(data.groups.length, 2);
  const [petro, faa] = data.groups;
  assert.equal(petro.title, 'Petrobras sobe diesel');
  assert.equal(petro.label, 'single');
  assert.deepEqual(petro.topics, ['oil']);
  assert.deepEqual(petro.regions, ['latam']);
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

// Items persist in state.items between runs, so stories survive rotating out of their feeds.
const H = h => new Date(NOW.getTime() + h * 3600e3);
const fixed = (id, outlet, title, published, type = 'news') => ({ id, title, summary: 's', link: 'https://x/' + id, outlet, lang: 'en', type, published, topics: [], regions: [] });

test('an item that rotates out of its feed still counts toward Confirmed next run', () => {
  const r1 = [
    ok('BBC', [fixed('b1', 'BBC', 'FAA outage grounds flights', '2026-11-14T09:00:00Z')]),
    ok('NPR', [fixed('n1', 'NPR', 'FAA outage grounds US flights', '2026-11-14T10:00:00Z')]),
    ok('CNBC', [fixed('c1', 'CNBC', 'Flights grounded by FAA outage', '2026-11-14T11:00:00Z')]),
  ];
  const run1 = buildData({ results: r1, keywords, state: { trending: {} }, now: NOW });
  assert.equal(run1.data.groups[0].label, 'confirmed');
  const r2 = [
    ok('BBC', [fixed('b1', 'BBC', 'FAA outage grounds flights', '2026-11-14T09:00:00Z')]),
    ok('NPR', [fixed('n2', 'NPR', 'Senate passes budget bill', '2026-11-14T12:30:00Z')]),
    { source: { name: 'CNBC' }, ok: false, items: [], error: 'HTTP 500' },
  ];
  const run2 = buildData({ results: r2, keywords, state: run1.state, now: H(1) });
  const faa = run2.data.groups.find(g => g.title.includes('FAA'));
  assert.equal(faa.label, 'confirmed');
  assert.equal(faa.outletCount, 3);
  assert.equal(run2.data.groups.length, 2);
});

test('a Now-confirmed story survives its social seed rotating out', () => {
  const run1 = buildData({ results: [ok('Hacker News', [fixed('h1', 'Hacker News', 'FAA outage grounds flights nationwide', '2026-11-14T08:00:00Z', 'social')])], keywords, state: { trending: {} }, now: NOW });
  assert.equal(run1.data.groups[0].label, 'trending');
  const r2 = [
    ok('Hacker News', [fixed('h2', 'Hacker News', 'Show HN: a tiny text editor', '2026-11-14T12:30:00Z', 'social')]),
    ok('BBC', [fixed('b1', 'BBC', 'FAA outage grounds flights', '2026-11-14T09:00:00Z')]),
    ok('NPR', [fixed('n1', 'NPR', 'FAA outage grounds US flights', '2026-11-14T10:00:00Z')]),
    ok('CNBC', [fixed('c1', 'CNBC', 'Flights grounded by FAA outage', '2026-11-14T11:00:00Z')]),
  ];
  const run2 = buildData({ results: r2, keywords, state: run1.state, now: H(1) });
  assert.equal(run2.data.groups.find(g => g.title.includes('FAA')).label, 'now-confirmed');
  const run3 = buildData({ results: r2, keywords, state: run2.state, now: H(2) });
  assert.equal(run3.data.groups.find(g => g.title.includes('FAA')).label, 'now-confirmed');
});

test('an undated item keeps its first-seen age across runs', () => {
  const undated = () => [ok('Nikkei', [fixed('k1', 'Nikkei', 'Japan exports rise in October', null)])];
  const run1 = buildData({ results: undated(), keywords, state: { trending: {} }, now: NOW });
  assert.equal(run1.data.groups[0].published, NOW.toISOString());
  const run2 = buildData({ results: undated(), keywords, state: run1.state, now: H(2) });
  assert.equal(run2.data.groups[0].published, NOW.toISOString());
  assert.equal(run2.data.groups[0].items[0].published, NOW.toISOString());
  assert.equal(run2.data.groups[0].items[0].firstSeen, undefined);
});

test('a future-dated item is clamped to now', () => {
  const { data } = buildData({ results: [ok('BBC', [fixed('f1', 'BBC', 'Clock skew story', '2026-11-14T18:00:00Z')])], keywords, state: { trending: {} }, now: NOW });
  assert.equal(data.groups[0].published, NOW.toISOString());
});

test('a future-dated item stays at its first-seen time on later runs', () => {
  const r = () => [ok('CSP', [fixed('f2', 'CSP', 'Sponsored post dated next week', '2026-11-17T12:00:00Z')])];
  const run1 = buildData({ results: r(), keywords, state: { trending: {} }, now: NOW });
  const run2 = buildData({ results: r(), keywords, state: run1.state, now: H(1) });
  assert.equal(run2.data.groups[0].published, NOW.toISOString());
});

test('state keeps only items within 48 hours; fresh content wins, earliest firstSeen kept', () => {
  const state = { trending: {}, items: [
    { ...fixed('old', 'BBC', 'Ancient story about ports', '2026-11-12T10:00:00Z'), firstSeen: '2026-11-12T10:00:00Z' },
    { ...fixed('k1', 'Nikkei', 'Old headline text', null), published: '2026-11-14T06:00:00.000Z', firstSeen: '2026-11-14T06:00:00.000Z' },
  ] };
  const { data, state: out } = buildData({ results: [ok('Nikkei', [fixed('k1', 'Nikkei', 'New headline text', null)])], keywords, state, now: NOW });
  assert.deepEqual(out.items.map(i => i.link), ['https://x/k1']);
  assert.equal(out.items[0].firstSeen, '2026-11-14T06:00:00.000Z');
  assert.equal(data.groups[0].title, 'New headline text');
  assert.equal(data.groups[0].published, '2026-11-14T06:00:00.000Z');
});

test('outputs newsOutletCount next to outletCount', () => {
  const results = [
    ok('BBC', [fixed('b1', 'BBC', 'FAA outage grounds flights', '2026-11-14T09:00:00Z')]),
    ok('NPR', [fixed('n1', 'NPR', 'FAA outage grounds US flights', '2026-11-14T10:00:00Z')]),
    ok('CNBC', [fixed('c1', 'CNBC', 'Flights grounded by FAA outage', '2026-11-14T11:00:00Z')]),
    ok('Lemmy', [fixed('l1', 'Lemmy', 'FAA outage grounds flights everywhere', '2026-11-14T11:10:00Z', 'social')]),
  ];
  const g = buildData({ results, keywords, state: { trending: {} }, now: NOW }).data.groups[0];
  assert.equal(g.outletCount, 4);
  assert.equal(g.newsOutletCount, 3);
});

test('same outlet and same headline under two links shows once', () => {
  const results = [
    ok('BBC', [fixed('w1', 'BBC', 'FAA outage grounds flights', '2026-11-14T09:00:00Z')], { section: 'World' }),
    ok('BBC', [fixed('t1', 'BBC', 'FAA Outage grounds flights!', '2026-11-14T09:05:00Z')], { section: 'Technology' }),
  ];
  const { data } = buildData({ results, keywords, state: { trending: {} }, now: NOW });
  assert.equal(data.groups.length, 1);
  assert.equal(data.groups[0].items.length, 1);
});

test('saved items are tagged again with the current keywords and source regions', () => {
  const old = { ...fixed('p1', 'Folha', 'Petrobras sobe diesel', '2026-11-14T11:00:00Z'), regions: ['brazil'], firstSeen: '2026-11-14T11:00:00.000Z' };
  const folha = { source: { name: 'Folha', regions: ['latam'] }, ok: true, items: [] };
  const { data } = buildData({ results: [folha], keywords, state: { trending: {}, items: [old] }, now: NOW });
  assert.deepEqual(data.groups[0].regions, ['latam']);
});

test('a home region counts only when every article in the story carries it', () => {
  const r = [
    { source: { name: 'Folha', regions: ['latam'] }, ok: true, items: [fixed('f1', 'Folha', 'Nvidia board rules out Huang return', '2026-11-14T10:00:00Z')] },
    ok('CNBC', [fixed('c1', 'CNBC', 'Nvidia board rules out Huang return as CEO', '2026-11-14T11:00:00Z')]),
    { source: { name: 'G1', regions: ['latam'] }, ok: true, items: [fixed('g1', 'G1', 'Prefeitura anuncia obras na avenida central', '2026-11-14T09:00:00Z')] },
  ];
  const { data } = buildData({ results: r, keywords, state: { trending: {} }, now: NOW });
  assert.deepEqual(data.groups.find(g => g.title.includes('Nvidia')).regions, ['world']);
  assert.deepEqual(data.groups.find(g => g.title.includes('Prefeitura')).regions, ['latam']);
});

test('each story gets one main topic, so it shows in one column only', () => {
  const kw = { topics: { economy: ['tariff*', 'market*'], politics: ['election', 'president'], oil: ['oil'] }, regions: {} };
  const results = [
    // Title says tariffs and president; two items lean economy (title + Business section), so economy wins.
    ok('BBC', [item('BBC', 'President announces new tariffs on steel imports', '2026-11-14T09:00:00Z')], { topics: ['economy'] }),
    ok('NPR', [item('NPR', 'Steel tariffs announced by the president', '2026-11-14T10:00:00Z')]),
    // Only the summary mentions oil; the title is about the election, so politics wins.
    ok('DW', [{ ...item('DW', 'Election result contested in Caracas', '2026-11-14T11:00:00Z'), summary: 'oil exports at stake' }]),
    // Even tie (one keyword each in the title) goes to the first column, Economy.
    ok('CNBC', [item('CNBC', 'Oil market slides', '2026-11-14T11:30:00Z')]),
  ];
  const { data } = buildData({ results, keywords: kw, state: { trending: {} }, now: NOW });
  const by = t => data.groups.find(g => g.title.includes(t));
  assert.equal(by('tariffs').topic, 'economy');
  assert.ok(by('tariffs').topics.includes('politics'));
  assert.equal(by('Election').topic, 'politics');
  assert.equal(by('Oil market').topic, 'economy');
});

test('a story with no topic has no main topic', () => {
  const { data } = buildData({ results: [ok('BBC', [item('BBC', 'Weather is nice', '2026-11-14T09:00:00Z')])], keywords: { topics: { tech: ['ai'] }, regions: {} }, state: { trending: {} }, now: NOW });
  assert.equal(data.groups[0].topic, null);
});
