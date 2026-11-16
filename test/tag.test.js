const test = require('node:test');
const assert = require('node:assert/strict');
const { tagItem, normalize } = require('../collector/tag');
const keywords = require('../collector/keywords.json');

const item = (title, summary = '') => ({ id: 'x', title, summary, link: 'https://x', outlet: 'O', lang: 'en', type: 'news', published: '2026-11-14T00:00:00.000Z', topics: [], regions: [] });

test('normalize lowercases, strips accents and punctuation', () => {
  assert.equal(normalize('Petróleo: Açúcar & U.S.!'), ' petroleo acucar u s ');
});

test('tags English, Spanish and Portuguese headlines', () => {
  const a = tagItem(item('Petrobras raises diesel prices'), keywords);
  assert.ok(a.topics.includes('oil'));
  assert.ok(a.regions.includes('latam'));

  const b = tagItem(item('El BCE mantiene los tipos', 'La inflación en Europa baja'), keywords);
  assert.ok(b.topics.includes('economy'));
  assert.ok(b.regions.includes('europe'));

  const c = tagItem(item('Zelensky pede mais ajuda à Ucrânia'), keywords);
  assert.ok(c.regions.includes('ukraine'));
});

test('star keywords match word prefixes but not mid-word', () => {
  const kw = { topics: { oil: ['petrol*'] }, regions: {} };
  assert.deepEqual(tagItem(item('Preço do petróleo sobe'), kw).topics, ['oil']);
  assert.deepEqual(tagItem(item('Antipetrol group'), kw).topics, []);
});

test('whole-word matching avoids false hits', () => {
  const kw = { topics: { tech: ['ai'] }, regions: {} };
  assert.deepEqual(tagItem(item('Said the chair'), kw).topics, []);
  assert.deepEqual(tagItem(item('New AI model'), kw).topics, ['tech']);
});

test('source defaults are added and world is the fallback region', () => {
  const kw = { topics: {}, regions: {} };
  const a = tagItem(item('Anything'), kw, { topics: ['science'], regions: ['japan'] });
  assert.deepEqual(a.topics, ['science']);
  assert.deepEqual(a.regions, ['japan']);
  const b = tagItem(item('Anything'), kw, {});
  assert.deepEqual(b.regions, ['world']);
});

test('does not mutate the input item', () => {
  const it = item('Oil prices rise');
  tagItem(it, keywords);
  assert.deepEqual(it.topics, []);
});

test('Latin America region covers Spanish-speaking countries too', () => {
  assert.ok(tagItem(item('Milei anuncia nuevo plan económico en Argentina'), keywords).regions.includes('latam'));
  assert.ok(tagItem(item('Sheinbaum meets US envoy in Mexico City'), keywords).regions.includes('latam'));
});

test('a source home region is dropped when the story is clearly about another region', () => {
  const src = { regions: ['latam'] };
  assert.deepEqual(tagItem(item('Conselho da Nvidia descarta retorno; Trump comenta'), keywords, src).regions, ['us']);
  assert.deepEqual(tagItem(item('Prefeitura anuncia obras na avenida'), keywords, src).regions, ['latam']);
  assert.ok(tagItem(item('Lula e Trump se reúnem'), keywords, src).regions.includes('latam'));
});
