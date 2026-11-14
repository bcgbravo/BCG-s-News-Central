const test = require('node:test');
const assert = require('node:assert/strict');
const { keyTerms, groupItems } = require('../collector/group');

let n = 0;
const item = (title, published, outlet = 'O' + (++n)) => ({ id: 'id' + n, title, summary: '', link: 'https://x/' + n, outlet, lang: 'en', type: 'news', published, topics: [], regions: [] });

test('keyTerms drops stop words, short words, accents and plural s', () => {
  const t = keyTerms('The FAA outage grounds flights across the U.S.');
  assert.deepEqual([...t].sort(), ['faa', 'flight', 'ground', 'outage']);
  assert.ok(keyTerms('Zelensky se reúne con Macron en París').has('pari'));
});

test('same story from several outlets forms one group', () => {
  const groups = groupItems([
    item('FAA outage grounds flights across US', '2026-11-13T10:00:00Z'),
    item('FAA system outage delays US flights', '2026-11-13T11:00:00Z'),
    item('Flights resume after FAA outage', '2026-11-13T15:00:00Z'),
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].items.length, 3);
});

test('groups across languages through shared names', () => {
  const groups = groupItems([
    item('Zelensky meets Macron in Paris', '2026-11-13T10:00:00Z'),
    item('Zelensky se reúne con Macron en París', '2026-11-13T11:00:00Z'),
  ]);
  assert.equal(groups.length, 1);
});

test('one shared common word is not enough', () => {
  const groups = groupItems([
    item('Trump tariffs hit steel imports', '2026-11-13T10:00:00Z'),
    item('Trump visits Japan for summit', '2026-11-13T11:00:00Z'),
  ]);
  assert.equal(groups.length, 2);
});

test('items more than 36 hours apart stay separate', () => {
  const groups = groupItems([
    item('FAA outage grounds flights', '2026-11-11T00:00:00Z'),
    item('FAA outage grounds flights again', '2026-11-13T00:00:00Z'),
  ]);
  assert.equal(groups.length, 2);
});

test('group id is the earliest item id and input order does not matter', () => {
  const a = item('Petrobras raises diesel price', '2026-11-13T12:00:00Z');
  const b = item('Petrobras diesel price raise confirmed', '2026-11-13T09:00:00Z');
  const groups = groupItems([a, b]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].id, b.id);
});
