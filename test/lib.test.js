const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../lib');

const NOW = new Date('2026-11-14T12:00:00Z');
const grp = (id, label, topics, regions, published, title = 'Story ' + id) => ({
  id, label, topics, regions, published, title, outlet: 'BBC', link: 'https://x/' + id, outletCount: 4, newsOutletCount: 3,
  items: [{ title, summary: 'Summary of ' + id, link: 'https://x/' + id, outlet: 'BBC', lang: 'en', type: 'news', published }],
});
const groups = [
  grp('a', 'single', ['oil'], ['latam'], '2026-11-14T11:00:00Z', 'Petrobras diesel'),
  grp('b', 'confirmed', ['oil'], ['world'], '2026-11-14T09:00:00Z', 'OPEC talks'),
  grp('c', 'trending', ['tech'], ['world'], '2026-11-14T11:30:00Z', 'New model rumour'),
  grp('d', 'now-confirmed', ['tech'], ['us'], '2026-11-14T10:00:00Z', 'FAA outage'),
];

test('columns list', () => {
  assert.deepEqual(L.COLUMNS.map(c => c.name), ['Economy', 'Politics', 'Tech / AI', 'Oil & Retail', 'Science', 'Trending online']);
});

test('topic column puts confirmed first, excludes trending', () => {
  assert.deepEqual(L.columnGroups(groups, 'oil', {}).map(g => g.id), ['b', 'a']);
  assert.deepEqual(L.columnGroups(groups, 'tech', {}).map(g => g.id), ['d']);
});

test('trending column only has trending groups', () => {
  assert.deepEqual(L.columnGroups(groups, 'trending', {}).map(g => g.id), ['c']);
});

test('region and search filters', () => {
  assert.deepEqual(L.columnGroups(groups, 'oil', { region: 'latam' }).map(g => g.id), ['a']);
  assert.deepEqual(L.columnGroups(groups, 'search', { query: 'faa' }).map(g => g.id), ['d']);
  assert.equal(L.matchesFilter(groups[0], { query: 'summary of a' }), true);
  assert.equal(L.matchesFilter(groups[0], { query: 'nothing' }), false);
});

test('badge, age and stale texts', () => {
  assert.equal(L.badgeText(groups[1]), 'Confirmed · 3 outlets');
  assert.equal(L.badgeText(groups[3]), 'Now confirmed · 3 outlets');
  assert.equal(L.badgeText(groups[0]), 'Single source');
  assert.equal(L.badgeText(groups[2]), 'Trending online');
  assert.equal(L.ageText('2026-11-14T11:59:40Z', NOW), 'just now');
  assert.equal(L.ageText('2026-11-14T11:15:00Z', NOW), '45 min ago');
  assert.equal(L.ageText('2026-11-14T07:00:00Z', NOW), '5 h ago');
  assert.equal(L.ageText('2026-11-12T12:00:00Z', NOW), '2 d ago');
  assert.equal(L.isStale('2026-11-14T10:29:00Z', NOW), true);
  assert.equal(L.isStale('2026-11-14T10:59:00Z', NOW), false);
});

test('brief prompt lists stories, labels, outlets and links', () => {
  const p = L.buildBriefPrompt([groups[3], groups[2]], 'Tech / AI');
  assert.match(p, /briefing on: Tech \/ AI/);
  assert.match(p, /1\. FAA outage \[Now confirmed\]/);
  assert.match(p, /2\. New model rumour \[Trending online, not confirmed by news outlets\]/);
  assert.match(p, /BBC \(2026-11-14 10:00 UTC\): FAA outage/);
  assert.match(p, /https:\/\/x\/d/);
  assert.match(p, /confirmed by several outlets/);
});

test('leadFor shows a Portuguese, then Spanish, headline under Latin America', () => {
  const at = '2026-11-14T10:00:00Z';
  const g = {
    title: 'Brazil cuts rates', link: 'https://en/1', outlet: 'BBC', published: at,
    items: [
      { title: 'Brazil cuts rates', link: 'https://en/1', outlet: 'BBC', lang: 'en', type: 'news', published: at },
      { title: 'Brasil baja tasas', link: 'https://es/1', outlet: 'El País', lang: 'es', type: 'news', published: at },
      { title: 'Copom corta juros', link: 'https://pt/1', outlet: 'Folha', lang: 'pt', type: 'news', published: at },
    ],
  };
  assert.equal(L.leadFor(g, 'latam').title, 'Copom corta juros');
  assert.equal(L.leadFor(g, 'latam').outlet, 'Folha');
  assert.equal(L.leadFor({ ...g, items: g.items.slice(0, 2) }, 'latam').title, 'Brasil baja tasas');
  assert.equal(L.leadFor(g, 'all').title, 'Brazil cuts rates');
  assert.equal(L.leadFor(g, 'europe').lang, 'en');
});

test('under Latin America, Spanish-speaking and Brazilian stories alternate', () => {
  const at = h => `2026-11-14T${String(h).padStart(2, '0')}:00:00Z`;
  const mk = (id, label, lang, h) => ({ id, label, topics: ['politics'], regions: ['latam'], published: at(h), title: id, outlet: 'O', link: 'https://x/' + id,
    items: [{ title: id, link: 'https://x/' + id, outlet: 'O', lang, type: 'news', published: at(h) }] });
  const list = [mk('br1', 'confirmed', 'pt', 9), mk('br2', 'confirmed', 'pt', 8), mk('br3', 'single', 'pt', 11), mk('ar1', 'single', 'es', 10), mk('pe1', 'single', 'es', 7)];
  assert.deepEqual(L.columnGroups(list, 'politics', { region: 'latam' }).map(g => g.id), ['ar1', 'br1', 'pe1', 'br2', 'br3']);
  assert.deepEqual(L.columnGroups(list, 'politics', {}).map(g => g.id), ['br1', 'br2', 'br3', 'ar1', 'pe1']);
});

test('a story with a main topic shows only in that column; search still finds it', () => {
  const both = { ...grp('e', 'confirmed', ['economy', 'politics'], ['world'], '2026-11-14T08:00:00Z', 'Tariff vote'), topic: 'politics' };
  assert.deepEqual(L.columnGroups([both], 'politics', {}).map(g => g.id), ['e']);
  assert.deepEqual(L.columnGroups([both], 'economy', {}).map(g => g.id), []);
  assert.deepEqual(L.columnGroups([both], 'search', { query: 'tariff' }).map(g => g.id), ['e']);
  // Older data without a main topic keeps the old behaviour.
  const old = grp('f', 'single', ['economy', 'politics'], ['world'], '2026-11-14T08:00:00Z');
  assert.deepEqual(L.columnGroups([old], 'economy', {}).map(g => g.id), ['f']);
});

test('search matches every word, in any order, ignoring accents and plurals', () => {
  const g = grp('s', 'confirmed', ['politics'], ['europe'], '2026-11-14T08:00:00Z', "Spain's snap election: Sánchez calls vote");
  for (const q of ['Spain elections', 'elections spain', 'spa', 'sanchez', 'Sánchez vote', 'ELECTION']) {
    assert.equal(L.matchesFilter(g, { query: q }), true, q);
  }
  for (const q of ['Spain budget', 'France election']) assert.equal(L.matchesFilter(g, { query: q }), false, q);
});
