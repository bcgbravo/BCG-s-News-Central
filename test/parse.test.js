const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parseFeed, stripHtml } = require('../collector/parse');

const fx = name => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const src = { name: 'Example', lang: 'en', type: 'news' };
const NOW = new Date('2026-11-14T12:00:00Z');

test('parses RSS items, strips HTML, drops items without link', () => {
  const items = parseFeed(fx('sample-rss.xml'), src, NOW);
  assert.equal(items.length, 2);
  const a = items[0];
  assert.equal(a.title, 'FAA outage grounds flights across US');
  assert.equal(a.link, 'https://example.com/faa-outage');
  assert.equal(a.summary, 'Air traffic & airports hit by a system failure.');
  assert.equal(a.published, '2026-11-13T14:00:00.000Z');
  assert.equal(a.outlet, 'Example');
  assert.equal(a.lang, 'en');
  assert.equal(a.type, 'news');
  assert.deepEqual(a.topics, []);
  assert.deepEqual(a.regions, []);
  assert.match(a.id, /^[0-9a-f]{12}$/);
});

test('keeps numeric titles as strings and marks missing dates as null', () => {
  // The collector fills a missing date from the first run that saw the item (see build.js).
  const items = parseFeed(fx('sample-rss.xml'), src, NOW);
  assert.equal(items[1].title, '2026');
  assert.equal(items[1].published, null);
});

test('parses Atom entries using the alternate link', () => {
  const items = parseFeed(fx('sample-atom.xml'), { name: 'Folha', lang: 'pt', type: 'news' }, NOW);
  assert.equal(items.length, 1);
  assert.equal(items[0].link, 'https://example.com/petrobras');
  assert.equal(items[0].summary, 'A estatal anunciou reajuste.');
  assert.equal(items[0].published, '2026-11-13T10:30:00.000Z');
});

test('rejects documents that are not feeds', () => {
  assert.throws(() => parseFeed('<html><body>hi</body></html>', src, NOW), /Not an RSS or Atom feed/);
});

test('trims long summaries to 300 characters', () => {
  const long = 'word '.repeat(200);
  const xml = `<rss><channel><item><title>T</title><link>https://x/1</link><description>${long}</description></item></channel></rss>`;
  const [item] = parseFeed(xml, src, NOW);
  assert.ok(item.summary.length <= 300);
  assert.ok(item.summary.endsWith('…'));
});

test('stripHtml removes tags and collapses spaces', () => {
  assert.equal(stripHtml('<p>a</p>\n<b>b</b>&nbsp;c'), 'a b c');
});

test('keeps only absolute http(s) links', () => {
  const xml = '<rss><channel>' +
    '<item><title>Script link</title><link>javascript:alert(1)</link></item>' +
    '<item><title>Bare guid</title><guid isPermaLink="false">abc-123</guid></item>' +
    '<item><title>Relative</title><link>/news/1</link></item>' +
    '<item><title>Good one</title><link>https://x/ok</link></item>' +
    '<item><title>Plain http</title><guid>http://x/guid</guid></item>' +
    '</channel></rss>';
  assert.deepEqual(parseFeed(xml, src, NOW).map(i => i.title), ['Good one', 'Plain http']);
});
