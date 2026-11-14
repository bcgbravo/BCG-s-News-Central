const test = require('node:test');
const assert = require('node:assert/strict');
const { labelGroups } = require('../collector/label');

const NOW = new Date('2026-11-14T12:00:00Z');
let n = 0;
const it = (outlet, type = 'news', id = 'x' + (++n)) => ({ id, outlet, type });
const g = (id, ...items) => ({ id, items });

test('3 distinct news outlets = confirmed, duplicates count once', () => {
  const { groups } = labelGroups([g('a', it('BBC'), it('BBC'), it('Folha'), it('El País'))], { trending: {} }, NOW);
  assert.equal(groups[0].label, 'confirmed');
  assert.equal(groups[0].newsOutletCount, 3);
  assert.equal(groups[0].outletCount, 3);
});

test('1-2 news outlets = single source', () => {
  const { groups } = labelGroups([g('a', it('BBC'), it('Reddit r/worldnews', 'social'))], { trending: {} }, NOW);
  assert.equal(groups[0].label, 'single');
});

// Trending memory is keyed by item id (it used to be the group id, which changes when the seed item rotates out).
test('social only = trending, its items remembered in state', () => {
  const { groups, state } = labelGroups([g('t1', it('Hacker News', 'social', 's1'), it('Lemmy', 'social', 's2'))], { trending: {} }, NOW);
  assert.equal(groups[0].label, 'trending');
  assert.deepEqual(state.trending, { s1: NOW.toISOString(), s2: NOW.toISOString() });
});

test('trending group later carried by 3 outlets = now-confirmed', () => {
  const state = { trending: { s1: '2026-11-14T08:00:00.000Z' } };
  const { groups } = labelGroups([g('t1', it('Hacker News', 'social', 's1'), it('BBC'), it('Verge'), it('Ars'))], state, NOW);
  assert.equal(groups[0].label, 'now-confirmed');
});

test('now-confirmed follows the remembered item even when the group id changes', () => {
  const state = { trending: { s1: '2026-11-14T08:00:00.000Z' } };
  const { groups } = labelGroups([g('other-id', it('BBC', 'news', 'b1'), it('Hacker News', 'social', 's1'), it('Verge'), it('Ars'))], state, NOW);
  assert.equal(groups[0].label, 'now-confirmed');
  const plain = labelGroups([g('t1', it('BBC'), it('Verge'), it('Ars'))], state, NOW).groups[0];
  assert.equal(plain.label, 'confirmed');
});

test('old trending entries are pruned after 72 hours, input state untouched', () => {
  const state = { trending: { old: '2026-11-10T00:00:00.000Z', fresh: '2026-11-14T00:00:00.000Z' } };
  const out = labelGroups([], state, NOW).state;
  assert.deepEqual(Object.keys(out.trending), ['fresh']);
  assert.ok(state.trending.old);
});
