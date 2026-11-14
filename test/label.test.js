const test = require('node:test');
const assert = require('node:assert/strict');
const { labelGroups } = require('../collector/label');

const NOW = new Date('2026-11-14T12:00:00Z');
const it = (outlet, type = 'news') => ({ outlet, type });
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

test('social only = trending, remembered in state', () => {
  const { groups, state } = labelGroups([g('t1', it('Hacker News', 'social'))], { trending: {} }, NOW);
  assert.equal(groups[0].label, 'trending');
  assert.equal(state.trending.t1, NOW.toISOString());
});

test('trending group later carried by 3 outlets = now-confirmed', () => {
  const state = { trending: { t1: '2026-11-14T08:00:00.000Z' } };
  const { groups } = labelGroups([g('t1', it('Hacker News', 'social'), it('BBC'), it('Verge'), it('Ars'))], state, NOW);
  assert.equal(groups[0].label, 'now-confirmed');
});

test('old trending entries are pruned after 72 hours, input state untouched', () => {
  const state = { trending: { old: '2026-11-10T00:00:00.000Z', fresh: '2026-11-14T00:00:00.000Z' } };
  const out = labelGroups([], state, NOW).state;
  assert.deepEqual(Object.keys(out.trending), ['fresh']);
  assert.ok(state.trending.old);
});
