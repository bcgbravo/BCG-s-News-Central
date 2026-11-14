# News Central Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A personal news desk on the Windows PC: a Node collector gathers free RSS/Atom feeds every 15 minutes, tags them by topic and region, groups the same story across outlets, labels how well confirmed it is, and a double-clickable page shows it in topic columns with a "Brief me" hand-off to Claude.

**Architecture:** Two parts that only share a data file. `collector/` (Node.js, CommonJS) fetches `sources.json`, runs pure pipeline modules (parse → tag → group → label → build) and writes `data/news.js` (`window.NEWS = {...}`) plus `data/news.json`. The page (`index.html`, `lib.js`, `app.js`, `styles.css`) loads `data/news.js` by script tag, so it works from `file://` with no server. `lib.js` holds the page's pure logic and is shared with Node tests.

**Tech Stack:** Node.js 24 (built-in `fetch`, `node:test`), `fast-xml-parser@4.5.0` (only dependency), plain HTML/CSS/JS in the page, Windows Task Scheduler via PowerShell.

Spec: `docs/superpowers/specs/2026-11-14-news-central-design.md`

## Global Constraints

- Runtime: Node.js 24 on Windows. No Python.
- Only one npm dependency: `fast-xml-parser` pinned to `4.5.0`. Tests use `node:test` and `node:assert/strict`, no test packages.
- Module format: CommonJS (`require` / `module.exports`).
- The page must work when `index.html` is opened directly from disk (`file://`), with no server and no build step.
- Headlines and summaries stay in their original language (English, Spanish, Portuguese). No translation.
- Topics (ids): `economy`, `politics`, `tech`, `oil`, `science`. Column names: Economy, Politics, Tech / AI, Oil & Retail, Science, Trending online.
- Regions (ids): `brazil`, `ukraine`, `europe`, `japan`, `us`, `world`. An item with no region gets `world`.
- Labels: `confirmed` (3+ distinct news outlets), `single` (1–2 news outlets), `trending` (social sources only), `now-confirmed` (was trending, now 3+ news outlets).
- Keep items from the last 48 hours. Group items only within 36 hours of each other.
- Per-source fetch timeout: 15 seconds. Summary trimmed to 300 characters.
- Stale warning when data is older than 60 minutes.
- Story card lists the first 8 outlets then "+N more". Column "Brief me" uses the column's top 15 stories.
- If every source fails, do not overwrite the previous data files.
- Schedule: every 15 minutes, hidden window.
- Commit messages end with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## File Structure

```
NewsCentral/
  package.json                 scripts + the one dependency
  sources.json                 feed list (outlet name, url, lang, type, default topics/regions)
  collector/
    parse.js                   parseFeed(xml, source, now) -> Item[]
    tag.js                     tagItem(item, keywords, source) -> Item
    keywords.json              topic/region keyword lists (EN/ES/PT)
    group.js                   keyTerms(title), groupItems(items) -> RawGroup[]
    label.js                   labelGroups(groups, state, now) -> {groups, state}
    build.js                   buildData({results, keywords, state, now, horoscope}) -> {data, state}
    fetch.js                   fetchSource(source, opts) -> Promise<Result>
    horoscope.js               getHoroscopes(prev, now, fetchImpl) -> Promise<Horoscope|null>
    collect.js                 run({root, dataDir, fetchImpl, now}) + CLI entry
  index.html, styles.css       page shell and styles
  lib.js                       page pure logic (UMD: window.NewsLib or module.exports)
  app.js                       page rendering and events
  setup-schedule.ps1           create/remove the scheduled task
  README.md                    how to run
  test/
    fixtures/sample-rss.xml, sample-atom.xml
    parse.test.js, tag.test.js, group.test.js, label.test.js, build.test.js,
    fetch.test.js, collect.test.js, lib.test.js
  data/                        written by collector (git-ignored)
```

Shared shapes (used across tasks):

```js
// Source (sources.json entry)
{ name: 'BBC', section: 'World', url: 'https://...', lang: 'en'|'es'|'pt', type: 'news'|'social',
  topics: ['economy'], regions: ['brazil'], enabled: true }

// Item (from parseFeed, enriched by tagItem)
{ id: '12hexchars', title, summary, link, outlet, lang, type, published: ISOString, topics: [], regions: [] }

// Result (from fetchSource)
{ source: Source, ok: boolean, items: Item[], error: string|null }

// Output group (in data.groups)
{ id, label, title, outlet, link, published, topics: [], regions: [], outletCount,
  items: [{ title, summary, link, outlet, lang, type, published }] }

// data (news.json / window.NEWS)
{ updated: ISOString, groups: OutputGroup[], sources: [{ name, ok, count, error }],
  horoscope: { date: 'YYYY-MM-DD', signs: { aries: 'text', ... } } | null }

// state (state.json)
{ trending: { [groupId]: ISOStringFirstSeenAsTrending } }
```

---

### Task 1: Project setup and feed parsing

**Files:**
- Create: `package.json`
- Create: `collector/parse.js`
- Create: `test/fixtures/sample-rss.xml`, `test/fixtures/sample-atom.xml`
- Test: `test/parse.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces: `parseFeed(xml: string, source: Source, now?: Date) -> Item[]` (topics/regions empty arrays), `stripHtml(s: string) -> string`.

- [ ] **Step 1: Create package.json and install the dependency**

```json
{
  "name": "news-central",
  "private": true,
  "type": "commonjs",
  "scripts": {
    "collect": "node collector/collect.js",
    "test": "node --test \"test/**/*.test.js\""
  },
  "dependencies": {
    "fast-xml-parser": "4.5.0"
  }
}
```

Run: `npm install`
Expected: `added 2 packages` (fast-xml-parser and strnum), `node_modules/` created (already git-ignored).

- [ ] **Step 2: Create the fixtures**

`test/fixtures/sample-rss.xml`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Sample RSS</title>
    <item>
      <title><![CDATA[FAA outage grounds flights across US]]></title>
      <link>https://example.com/faa-outage</link>
      <description>&lt;p&gt;Air traffic &amp; airports hit by a &lt;b&gt;system&lt;/b&gt; failure.&lt;/p&gt;</description>
      <pubDate>Fri, 13 Nov 2026 14:00:00 GMT</pubDate>
    </item>
    <item>
      <title>2026</title>
      <link>https://example.com/numeric-title</link>
      <description>Numeric title must stay a string.</description>
    </item>
    <item>
      <title>No link item</title>
    </item>
  </channel>
</rss>
```

`test/fixtures/sample-atom.xml`:

```xml
<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Sample Atom</title>
  <entry>
    <title>Petrobras sobe preço do diesel</title>
    <link rel="alternate" href="https://example.com/petrobras"/>
    <link rel="self" href="https://example.com/self"/>
    <updated>2026-11-13T10:30:00Z</updated>
    <summary type="html">&lt;div&gt;A estatal anunciou reajuste.&lt;/div&gt;</summary>
  </entry>
</feed>
```

- [ ] **Step 3: Write the failing test**

`test/parse.test.js`:

```js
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

test('keeps numeric titles as strings and defaults missing dates to now', () => {
  const items = parseFeed(fx('sample-rss.xml'), src, NOW);
  assert.equal(items[1].title, '2026');
  assert.equal(items[1].published, NOW.toISOString());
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
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `node --test test/parse.test.js`
Expected: FAIL with `Cannot find module '../collector/parse'`.

- [ ] **Step 5: Implement collector/parse.js**

```js
const { XMLParser } = require('fast-xml-parser');
const crypto = require('crypto');

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false,
  processEntities: true,
  htmlEntities: true,
});

function text(v) {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === 'object') return text(v['#text'] ?? '');
  return '';
}

function stripHtml(s) {
  return String(s)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function trimTo(s, n) {
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
}

function atomLink(link) {
  const links = Array.isArray(link) ? link : [link];
  const alt = links.find(l => l && typeof l === 'object' && (l['@_rel'] === 'alternate' || !l['@_rel'])) || links[0];
  if (!alt) return '';
  return typeof alt === 'object' ? (alt['@_href'] || text(alt)) : String(alt);
}

function toIso(s) {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d) ? null : d.toISOString();
}

function parseFeed(xml, source, now = new Date()) {
  const doc = parser.parse(xml);
  let entries;
  let atom = false;
  if (doc.rss && doc.rss.channel) entries = [].concat(doc.rss.channel.item || []);
  else if (doc['rdf:RDF']) entries = [].concat(doc['rdf:RDF'].item || []);
  else if (doc.feed) { entries = [].concat(doc.feed.entry || []); atom = true; }
  else throw new Error('Not an RSS or Atom feed');

  return entries
    .map(e => {
      const link = (atom ? atomLink(e.link) : text(e.link) || text(e.guid)).trim();
      const title = stripHtml(text(e.title));
      const rawSummary = atom ? (e.summary || e.content) : (e.description || e['content:encoded']);
      const summary = trimTo(stripHtml(text(rawSummary)), 300);
      const rawDate = atom ? (e.published || e.updated) : (e.pubDate || e['dc:date']);
      const published = toIso(text(rawDate)) || now.toISOString();
      return {
        id: crypto.createHash('sha1').update(link || title).digest('hex').slice(0, 12),
        title, summary, link,
        outlet: source.name, lang: source.lang, type: source.type,
        published, topics: [], regions: [],
      };
    })
    .filter(i => i.title && i.link);
}

module.exports = { parseFeed, stripHtml };
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `node --test test/parse.test.js`
Expected: PASS, 6 tests.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json collector/parse.js test/parse.test.js test/fixtures
git commit -m "feat: parse RSS and Atom feeds into news items

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Topic and region tagging

**Files:**
- Create: `collector/tag.js`
- Create: `collector/keywords.json`
- Test: `test/tag.test.js`

**Interfaces:**
- Consumes: Item shape from Task 1.
- Produces: `tagItem(item: Item, keywords: {topics: {[id]: string[]}, regions: {[id]: string[]}}, source?: {topics?: string[], regions?: string[]}) -> Item` (new object; never mutates input), `normalize(s: string) -> string` (lowercase, no accents, words separated by single spaces, padded with one space each side).
- Keyword rules: matched as whole words after normalizing; a keyword ending in `*` matches any word starting with the stem (`petrol*` matches `petroleo`, `petrol`, `petroleum`). Multi-word keywords match as a phrase.

- [ ] **Step 1: Write the failing test**

`test/tag.test.js`:

```js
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
  assert.ok(a.regions.includes('brazil'));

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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/tag.test.js`
Expected: FAIL with `Cannot find module '../collector/tag'`.

- [ ] **Step 3: Create collector/keywords.json**

```json
{
  "topics": {
    "economy": ["economy", "economic*", "inflation", "gdp", "recession", "interest rate*", "central bank", "federal reserve", "fed", "ecb", "bank of japan", "boj", "stock*", "market*", "bond*", "tariff*", "trade", "jobs", "unemployment", "currency", "yen", "dollar", "imf", "budget", "debt", "economia", "economico*", "inflacion", "inflacao", "pib", "recesion", "recessao", "bolsa", "mercado*", "juros", "tipos de interes", "tasa*", "banco central", "bce", "desemprego", "desempleo", "arancel*", "tarifa*", "comercio", "moeda", "divida", "deuda", "copom", "selic", "ibovespa", "dolar"],
    "politics": ["election*", "president", "prime minister", "parliament", "congress", "senate", "minister", "government", "vote", "voters", "coalition", "sanction*", "nato", "diplomat*", "summit", "eleccion*", "eleicao", "eleicoes", "presidente", "primer ministro", "primeiro ministro", "parlamento", "congreso", "congresso", "senado", "ministro", "ministra", "gobierno", "governo", "votacao", "votacion", "sancion*", "sancao", "sancoes", "cumbre", "cupula", "lula", "bolsonaro", "trump", "zelensky", "putin"],
    "tech": ["ai", "artificial intelligence", "openai", "anthropic", "claude", "chatgpt", "gemini", "llm", "chip*", "semiconductor*", "nvidia", "apple", "google", "microsoft", "meta", "amazon", "software", "cyber*", "hack*", "robot*", "startup*", "technology", "tech", "outage", "inteligencia artificial", "ia", "tecnologia", "ciberataque", "algoritmo*"],
    "oil": ["oil", "crude", "brent", "wti", "opec", "petrol*", "gasoline", "diesel", "fuel*", "refiner*", "refinery", "gas station*", "convenience store*", "forecourt", "lng", "natural gas", "pipeline", "exxon", "chevron", "shell", "bp", "totalenergies", "aramco", "petrobras", "repsol", "ypf", "retail*", "walmart", "costco", "combustivel", "combustiveis", "combustible*", "gasolina", "gasolinera*", "posto*", "refinaria*", "refineria*", "crudo", "varejo", "varejista*", "minorista*"],
    "science": ["science", "scientist*", "study", "research*", "nasa", "space", "climate", "physics", "biology", "species", "vaccine*", "medical", "health", "genome", "astronom*", "ciencia", "cientifico*", "cientista*", "estudio", "estudo", "pesquisa*", "investigacion", "espacio", "espaco", "clima", "vacuna*", "vacina*", "saude", "salud"]
  },
  "regions": {
    "brazil": ["brazil", "brazilian*", "brasil", "brasileir*", "brasilen*", "sao paulo", "rio de janeiro", "brasilia", "lula", "bolsonaro", "petrobras", "ibovespa", "selic", "copom", "stf"],
    "ukraine": ["ukraine", "ukrainian*", "ucrania", "ucranian*", "kyiv", "kiev", "zelensky", "zelenskiy", "zelenskyy", "donbas", "kharkiv", "odesa", "crimea", "crimeia"],
    "europe": ["europe", "european*", "european union", "brussels", "ecb", "bce", "nato", "germany", "german", "france", "french", "spain", "spanish", "italy", "poland", "netherlands", "britain", "british", "london", "paris", "berlin", "madrid", "rome", "europa", "europe*", "union europea", "uniao europeia", "bruselas", "bruxelas", "alemania", "alemanha", "francia", "franca", "espana", "espanha", "italia", "polonia", "reino unido"],
    "japan": ["japan", "japanese", "tokyo", "osaka", "yen", "nikkei", "boj", "bank of japan", "japon", "japones*", "japao", "japonesa*", "toquio", "tokio"],
    "us": ["u s", "united states", "america", "american*", "washington", "white house", "trump", "federal reserve", "faa", "congress", "senate", "wall street", "estados unidos", "eeuu", "eua", "casa blanca", "casa branca"]
  }
}
```

- [ ] **Step 4: Implement collector/tag.js**

```js
function normalize(s) {
  const body = String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return ' ' + body + ' ';
}

function matchesAny(text, list) {
  for (const raw of list) {
    const star = raw.endsWith('*');
    const kw = normalize(star ? raw.slice(0, -1) : raw).trim();
    if (!kw) continue;
    if (star ? text.includes(' ' + kw) : text.includes(' ' + kw + ' ')) return true;
  }
  return false;
}

function tagItem(item, keywords, source = {}) {
  const text = normalize(item.title + ' ' + (item.summary || ''));
  const topics = new Set(source.topics || []);
  const regions = new Set(source.regions || []);
  for (const [id, list] of Object.entries(keywords.topics || {})) if (matchesAny(text, list)) topics.add(id);
  for (const [id, list] of Object.entries(keywords.regions || {})) if (matchesAny(text, list)) regions.add(id);
  if (regions.size === 0) regions.add('world');
  return { ...item, topics: [...topics], regions: [...regions] };
}

module.exports = { tagItem, normalize };
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `node --test test/tag.test.js`
Expected: PASS, 6 tests.

- [ ] **Step 6: Commit**

```bash
git add collector/tag.js collector/keywords.json test/tag.test.js
git commit -m "feat: tag items by topic and region in EN, ES and PT

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Grouping the same story across outlets

**Files:**
- Create: `collector/group.js`
- Test: `test/group.test.js`

**Interfaces:**
- Consumes: Item shape (uses `id`, `title`, `published`).
- Produces: `keyTerms(title: string) -> Set<string>`, `groupItems(items: Item[]) -> RawGroup[]` where `RawGroup = { id: string, items: Item[] }`. Group `id` is the `id` of its earliest item.
- Rule: process items oldest first. An item joins the best existing group when it shares at least 2 key terms with the group's accumulated terms, the shared count divided by `min(item terms, group's first-item terms)` is at least 0.4, and the item is within 36 hours of the group's newest item. Otherwise it starts a new group.

- [ ] **Step 1: Write the failing test**

`test/group.test.js`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/group.test.js`
Expected: FAIL with `Cannot find module '../collector/group'`.

- [ ] **Step 3: Implement collector/group.js**

```js
const STOP = new Set(`
the and for with from that this are was were has have had will would after over into about says said new more than
its his her their they what who how why when amid not but can could may might just out off across against between
during before under while year years week today first last report reports news live update updates video watch
del los las por para con que una uno sus mas tras como sobre este esta entre sin ser han dice segun ante hasta desde pero
dos das nos nas com uma apos mais diz ate sem pelo pela seu sua ele ela isso esse essa
`.split(/\s+/).filter(Boolean));

const WINDOW_MS = 36 * 3600 * 1000;

function keyTerms(title) {
  const words = String(title)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ');
  const out = new Set();
  for (let w of words) {
    if (!w) continue;
    const isNumber = /^\d+$/.test(w);
    if (w.length < 3 && !(isNumber && w.length >= 2)) continue;
    if (STOP.has(w)) continue;
    if (!isNumber && w.length > 4 && w.endsWith('s')) w = w.slice(0, -1);
    out.add(w);
  }
  return out;
}

function groupItems(items) {
  const sorted = [...items].sort((a, b) => a.published.localeCompare(b.published));
  const groups = [];
  for (const it of sorted) {
    const terms = keyTerms(it.title);
    const t = Date.parse(it.published);
    let best = null;
    let bestScore = 0;
    for (const g of groups) {
      if (t - g.newest > WINDOW_MS) continue;
      let shared = 0;
      for (const w of terms) if (g.terms.has(w)) shared++;
      const score = shared / Math.max(1, Math.min(terms.size, g.firstTerms.size));
      if (shared >= 2 && score >= 0.4 && score > bestScore) { best = g; bestScore = score; }
    }
    if (best) {
      best.items.push(it);
      for (const w of terms) best.terms.add(w);
      best.newest = Math.max(best.newest, t);
    } else {
      groups.push({ id: it.id, items: [it], terms: new Set(terms), firstTerms: terms, newest: t });
    }
  }
  return groups.map(g => ({ id: g.id, items: g.items }));
}

module.exports = { keyTerms, groupItems };
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test test/group.test.js`
Expected: PASS, 6 tests. If the FAA test fails because a word like `across` is not removed, check that it is in `STOP`.

- [ ] **Step 5: Commit**

```bash
git add collector/group.js test/group.test.js
git commit -m "feat: group the same story across outlets and languages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Confirmation labels

**Files:**
- Create: `collector/label.js`
- Test: `test/label.test.js`

**Interfaces:**
- Consumes: `RawGroup` from Task 3 (items have `type` and `outlet`).
- Produces: `labelGroups(groups: RawGroup[], state: {trending: {}}, now: Date) -> { groups: LabeledGroup[], state }` where `LabeledGroup = RawGroup & { label, outletCount, newsOutletCount }`. `CONFIRM_OUTLETS = 3` exported. State entries older than 72 hours are dropped.

- [ ] **Step 1: Write the failing test**

`test/label.test.js`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/label.test.js`
Expected: FAIL with `Cannot find module '../collector/label'`.

- [ ] **Step 3: Implement collector/label.js**

```js
const CONFIRM_OUTLETS = 3;
const STATE_KEEP_MS = 72 * 3600 * 1000;

function labelGroups(groups, state = { trending: {} }, now = new Date()) {
  const trending = { ...((state && state.trending) || {}) };
  const labeled = groups.map(g => {
    const news = new Set(g.items.filter(i => i.type === 'news').map(i => i.outlet));
    const all = new Set(g.items.map(i => i.outlet));
    let label;
    if (news.size >= CONFIRM_OUTLETS) label = trending[g.id] ? 'now-confirmed' : 'confirmed';
    else if (news.size === 0) {
      label = 'trending';
      if (!trending[g.id]) trending[g.id] = now.toISOString();
    } else label = 'single';
    return { ...g, label, outletCount: all.size, newsOutletCount: news.size };
  });
  const cutoff = now.getTime() - STATE_KEEP_MS;
  for (const [id, seen] of Object.entries(trending)) if (Date.parse(seen) < cutoff) delete trending[id];
  return { groups: labeled, state: { ...state, trending } };
}

module.exports = { labelGroups, CONFIRM_OUTLETS };
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test test/label.test.js`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add collector/label.js test/label.test.js
git commit -m "feat: label stories confirmed, single source or trending

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Building the output data

**Files:**
- Create: `collector/build.js`
- Test: `test/build.test.js`

**Interfaces:**
- Consumes: `tagItem` (Task 2), `groupItems` (Task 3), `labelGroups` (Task 4), Result shape.
- Produces: `buildData({ results: Result[], keywords, state, now: Date, horoscope }) -> { data, state }` with `data` exactly as in the shared shapes. `KEEP_MS = 48h` exported.
- Rules: skip failed results; drop items older than 48 h; drop repeated links (first seen wins); group title/outlet/link come from the newest news item (or the newest item if none are news); group `published` is the newest item's time; groups sorted newest first; group items sorted newest first and without `id`, `topics`, `regions`.

- [ ] **Step 1: Write the failing test**

`test/build.test.js`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/build.test.js`
Expected: FAIL with `Cannot find module '../collector/build'`.

- [ ] **Step 3: Implement collector/build.js**

```js
const { tagItem } = require('./tag');
const { groupItems } = require('./group');
const { labelGroups } = require('./label');

const KEEP_MS = 48 * 3600 * 1000;

function union(items, key) {
  const s = new Set();
  for (const i of items) for (const v of i[key] || []) s.add(v);
  return [...s];
}

function buildData({ results, keywords, state, now = new Date(), horoscope = null }) {
  const cutoff = now.getTime() - KEEP_MS;
  const seen = new Set();
  const items = [];
  for (const r of results) {
    if (!r.ok) continue;
    for (const it of r.items) {
      if (Date.parse(it.published) < cutoff) continue;
      if (seen.has(it.link)) continue;
      seen.add(it.link);
      items.push(tagItem(it, keywords, r.source));
    }
  }

  const { groups, state: newState } = labelGroups(groupItems(items), state, now);

  const out = groups
    .map(g => {
      const byNewest = [...g.items].sort((a, b) => b.published.localeCompare(a.published));
      const lead = byNewest.find(i => i.type === 'news') || byNewest[0];
      return {
        id: g.id,
        label: g.label,
        title: lead.title,
        outlet: lead.outlet,
        link: lead.link,
        published: byNewest[0].published,
        topics: union(g.items, 'topics'),
        regions: union(g.items, 'regions'),
        outletCount: g.outletCount,
        items: byNewest.map(({ id, topics, regions, ...rest }) => rest),
      };
    })
    .sort((a, b) => b.published.localeCompare(a.published));

  const sources = results.map(r => ({
    name: r.source.section ? `${r.source.name} · ${r.source.section}` : r.source.name,
    ok: r.ok,
    count: r.ok ? r.items.length : 0,
    error: r.ok ? null : r.error,
  }));

  return { data: { updated: now.toISOString(), groups: out, sources, horoscope }, state: newState };
}

module.exports = { buildData, KEEP_MS };
```

- [ ] **Step 4: Run the test to verify it passes**

Fixture times pass through unchanged because `item()` builds them directly, not through `parseFeed`.

Run: `node --test test/build.test.js`
Expected: PASS, 3 tests.

- [ ] **Step 5: Run the whole suite**

Run: `npm test`
Expected: PASS, all tests from Tasks 1–5.

- [ ] **Step 6: Commit**

```bash
git add collector/build.js test/build.test.js
git commit -m "feat: build the news data file from fetched results

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Fetching, horoscope, collector entry point and sources

**Files:**
- Create: `collector/fetch.js`, `collector/horoscope.js`, `collector/collect.js`, `sources.json`
- Test: `test/fetch.test.js`, `test/collect.test.js`

**Interfaces:**
- Consumes: `parseFeed` (Task 1), `buildData` (Task 5).
- Produces:
  - `fetchSource(source, { timeoutMs = 15000, fetchImpl = fetch, now = new Date() }) -> Promise<Result>` (never throws).
  - `getHoroscopes(prev, now = new Date(), fetchImpl = fetch) -> Promise<Horoscope|null>`; returns `prev` unchanged if `prev.date` is today (UTC date) or if any sign fails.
  - `run({ root, dataDir, fetchImpl = fetch, now = new Date() }) -> Promise<{ written: boolean, okCount, total, stories }>`; writes `news.json`, `news.js`, `state.json` atomically; writes nothing when every source fails.
  - CLI: `node collector/collect.js` calls `run` with `root` = project folder and `dataDir` = `root/data`, prints `N/M sources ok, K stories`, exit code 1 when nothing was written.

- [ ] **Step 1: Write the failing tests**

`test/fetch.test.js`:

```js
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
  const body = JSON.stringify({ data: { horoscope_data: 'Stars align.' } });
  const out = await getHoroscopes(null, new Date('2026-11-14T08:00:00Z'), fakeFetch(200, body));
  assert.equal(out.date, '2026-11-14');
  assert.equal(Object.keys(out.signs).length, 12);
  assert.equal(out.signs.leo, 'Stars align.');
  const prev = { date: '2026-11-13', signs: { aries: 'old' } };
  const kept = await getHoroscopes(prev, new Date('2026-11-14T08:00:00Z'), fakeFetch(500, ''));
  assert.equal(kept, prev);
});
```

`test/collect.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run } = require('../collector/collect');

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-'));
  fs.mkdirSync(path.join(root, 'collector'));
  fs.copyFileSync(path.join(__dirname, '..', 'collector', 'keywords.json'), path.join(root, 'collector', 'keywords.json'));
  fs.writeFileSync(path.join(root, 'sources.json'), JSON.stringify([
    { name: 'A', url: 'https://a', lang: 'en', type: 'news', topics: [], regions: [], enabled: true },
    { name: 'Off', url: 'https://off', lang: 'en', type: 'news', enabled: false },
  ]));
  return { root, dataDir: path.join(root, 'data') };
}
const NOW = new Date('2026-11-14T12:00:00Z');
const RSS = '<rss><channel><item><title>Oil prices jump on supply worries</title><link>https://a/1</link><pubDate>Sat, 14 Nov 2026 11:00:00 GMT</pubDate></item></channel></rss>';
const horoBody = JSON.stringify({ data: { horoscope_data: 'Fine.' } });
const fetchOk = async url => ({ ok: true, status: 200, text: async () => RSS, json: async () => JSON.parse(horoBody) });

test('writes news.json, news.js and state.json; skips disabled sources', async () => {
  const { root, dataDir } = setup();
  const res = await run({ root, dataDir, fetchImpl: fetchOk, now: NOW });
  assert.deepEqual(res, { written: true, okCount: 1, total: 1, stories: 1 });
  const data = JSON.parse(fs.readFileSync(path.join(dataDir, 'news.json'), 'utf8'));
  assert.equal(data.groups[0].title, 'Oil prices jump on supply worries');
  assert.equal(data.horoscope.signs.aries, 'Fine.');
  const js = fs.readFileSync(path.join(dataDir, 'news.js'), 'utf8');
  assert.ok(js.startsWith('window.NEWS = {'));
  assert.ok(fs.existsSync(path.join(dataDir, 'state.json')));
});

test('keeps previous data when every source fails', async () => {
  const { root, dataDir } = setup();
  await run({ root, dataDir, fetchImpl: fetchOk, now: NOW });
  const before = fs.readFileSync(path.join(dataDir, 'news.json'), 'utf8');
  const res = await run({ root, dataDir, fetchImpl: async () => { throw new Error('offline'); }, now: NOW });
  assert.equal(res.written, false);
  assert.equal(fs.readFileSync(path.join(dataDir, 'news.json'), 'utf8'), before);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test test/fetch.test.js test/collect.test.js`
Expected: FAIL with `Cannot find module '../collector/fetch'`.

- [ ] **Step 3: Implement collector/fetch.js**

```js
const { parseFeed } = require('./parse');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) NewsCentral/1.0 (personal news reader)';

async function fetchSource(source, { timeoutMs = 15000, fetchImpl = fetch, now = new Date() } = {}) {
  try {
    const res = await fetchImpl(source.url, {
      headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const xml = await res.text();
    return { source, ok: true, items: parseFeed(xml, source, now), error: null };
  } catch (e) {
    const error = e && e.name === 'TimeoutError' ? 'Timed out' : (e && e.message) || String(e);
    return { source, ok: false, items: [], error };
  }
}

module.exports = { fetchSource };
```

- [ ] **Step 4: Implement collector/horoscope.js**

```js
const SIGNS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'];
const urlFor = sign => `https://horoscope-app-api.vercel.app/api/v1/get-horoscope/daily?sign=${sign}&day=TODAY`;

async function getHoroscopes(prev, now = new Date(), fetchImpl = fetch) {
  const today = now.toISOString().slice(0, 10);
  if (prev && prev.date === today) return prev;
  try {
    const signs = {};
    await Promise.all(SIGNS.map(async sign => {
      const res = await fetchImpl(urlFor(sign), { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const body = await res.json();
      const text = body && body.data && body.data.horoscope_data;
      if (!text) throw new Error('No horoscope text for ' + sign);
      signs[sign] = String(text);
    }));
    return { date: today, signs };
  } catch (e) {
    return prev || null;
  }
}

module.exports = { getHoroscopes, SIGNS };
```

- [ ] **Step 5: Implement collector/collect.js**

```js
const fs = require('fs');
const path = require('path');
const { fetchSource } = require('./fetch');
const { getHoroscopes } = require('./horoscope');
const { buildData } = require('./build');

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeAtomic(file, text) {
  fs.writeFileSync(file + '.tmp', text);
  fs.renameSync(file + '.tmp', file);
}

async function run({ root, dataDir, fetchImpl = fetch, now = new Date() }) {
  const sources = readJson(path.join(root, 'sources.json'), []).filter(s => s.enabled !== false);
  const keywords = readJson(path.join(root, 'collector', 'keywords.json'), { topics: {}, regions: {} });
  const state = readJson(path.join(dataDir, 'state.json'), { trending: {} });
  const prev = readJson(path.join(dataDir, 'news.json'), null);

  const results = await Promise.all(sources.map(s => fetchSource(s, { fetchImpl, now })));
  const okCount = results.filter(r => r.ok).length;
  if (okCount === 0) return { written: false, okCount, total: sources.length, stories: 0 };

  const horoscope = await getHoroscopes(prev && prev.horoscope, now, fetchImpl);
  const { data, state: newState } = buildData({ results, keywords, state, now, horoscope });

  fs.mkdirSync(dataDir, { recursive: true });
  const json = JSON.stringify(data);
  writeAtomic(path.join(dataDir, 'news.json'), json);
  writeAtomic(path.join(dataDir, 'news.js'), 'window.NEWS = ' + json + ';\n');
  writeAtomic(path.join(dataDir, 'state.json'), JSON.stringify(newState));
  return { written: true, okCount, total: sources.length, stories: data.groups.length };
}

if (require.main === module) {
  const root = path.join(__dirname, '..');
  run({ root, dataDir: path.join(root, 'data') })
    .then(r => {
      if (r.written) console.log(`${r.okCount}/${r.total} sources ok, ${r.stories} stories`);
      else { console.error(`All ${r.total} sources failed; kept previous data.`); process.exitCode = 1; }
    })
    .catch(e => { console.error(e); process.exitCode = 1; });
}

module.exports = { run };
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `node --test test/fetch.test.js test/collect.test.js`
Expected: PASS, 7 tests.

- [ ] **Step 7: Create sources.json**

Outlet `name` is what counts toward "3 outlets", so all feeds from one outlet share the same `name` and differ by `section`.

```json
[
  { "name": "BBC", "section": "World", "url": "https://feeds.bbci.co.uk/news/world/rss.xml", "lang": "en", "type": "news", "topics": ["politics"], "regions": [], "enabled": true },
  { "name": "BBC", "section": "Business", "url": "https://feeds.bbci.co.uk/news/business/rss.xml", "lang": "en", "type": "news", "topics": ["economy"], "regions": [], "enabled": true },
  { "name": "BBC", "section": "Technology", "url": "https://feeds.bbci.co.uk/news/technology/rss.xml", "lang": "en", "type": "news", "topics": ["tech"], "regions": [], "enabled": true },
  { "name": "BBC", "section": "Science", "url": "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", "lang": "en", "type": "news", "topics": ["science"], "regions": [], "enabled": true },
  { "name": "BBC Brasil", "url": "https://feeds.bbci.co.uk/portuguese/rss.xml", "lang": "pt", "type": "news", "topics": [], "regions": ["brazil"], "enabled": true },
  { "name": "The Guardian", "section": "World", "url": "https://www.theguardian.com/world/rss", "lang": "en", "type": "news", "topics": ["politics"], "regions": [], "enabled": true },
  { "name": "The Guardian", "section": "Business", "url": "https://www.theguardian.com/uk/business/rss", "lang": "en", "type": "news", "topics": ["economy"], "regions": [], "enabled": true },
  { "name": "The Guardian", "section": "Technology", "url": "https://www.theguardian.com/uk/technology/rss", "lang": "en", "type": "news", "topics": ["tech"], "regions": [], "enabled": true },
  { "name": "Al Jazeera", "url": "https://www.aljazeera.com/xml/rss/all.xml", "lang": "en", "type": "news", "topics": [], "regions": [], "enabled": true },
  { "name": "Deutsche Welle", "url": "https://rss.dw.com/rdf/rss-en-all", "lang": "en", "type": "news", "topics": [], "regions": [], "enabled": true },
  { "name": "France 24", "url": "https://www.france24.com/en/rss", "lang": "en", "type": "news", "topics": [], "regions": [], "enabled": true },
  { "name": "Euronews", "url": "https://www.euronews.com/rss", "lang": "en", "type": "news", "topics": [], "regions": ["europe"], "enabled": true },
  { "name": "Politico Europe", "url": "https://www.politico.eu/feed/", "lang": "en", "type": "news", "topics": ["politics"], "regions": ["europe"], "enabled": true },
  { "name": "NPR", "url": "https://feeds.npr.org/1001/rss.xml", "lang": "en", "type": "news", "topics": [], "regions": [], "enabled": true },
  { "name": "CNBC", "url": "https://www.cnbc.com/id/100003114/device/rss/rss.html", "lang": "en", "type": "news", "topics": ["economy"], "regions": [], "enabled": true },
  { "name": "MarketWatch", "url": "https://feeds.content.dowjones.io/public/rss/mw_topstories", "lang": "en", "type": "news", "topics": ["economy"], "regions": [], "enabled": true },
  { "name": "El País", "section": "Internacional", "url": "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/internacional/portada", "lang": "es", "type": "news", "topics": ["politics"], "regions": [], "enabled": true },
  { "name": "El País", "section": "Economía", "url": "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/economia/portada", "lang": "es", "type": "news", "topics": ["economy"], "regions": [], "enabled": true },
  { "name": "El País", "section": "Tecnología", "url": "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/tecnologia/portada", "lang": "es", "type": "news", "topics": ["tech"], "regions": [], "enabled": true },
  { "name": "Folha de S.Paulo", "section": "Em cima da hora", "url": "https://feeds.folha.uol.com.br/emcimadahora/rss091.xml", "lang": "pt", "type": "news", "topics": [], "regions": ["brazil"], "enabled": true },
  { "name": "Folha de S.Paulo", "section": "Mercado", "url": "https://feeds.folha.uol.com.br/mercado/rss091.xml", "lang": "pt", "type": "news", "topics": ["economy"], "regions": ["brazil"], "enabled": true },
  { "name": "G1", "url": "https://g1.globo.com/rss/g1/", "lang": "pt", "type": "news", "topics": [], "regions": ["brazil"], "enabled": true },
  { "name": "G1", "section": "Economia", "url": "https://g1.globo.com/rss/g1/economia/", "lang": "pt", "type": "news", "topics": ["economy"], "regions": ["brazil"], "enabled": true },
  { "name": "Agência Brasil", "url": "https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml", "lang": "pt", "type": "news", "topics": [], "regions": ["brazil"], "enabled": true },
  { "name": "Kyiv Independent", "url": "https://kyivindependent.com/news-archive/rss/", "lang": "en", "type": "news", "topics": ["politics"], "regions": ["ukraine"], "enabled": true },
  { "name": "Ukrainska Pravda", "url": "https://www.pravda.com.ua/eng/rss/", "lang": "en", "type": "news", "topics": ["politics"], "regions": ["ukraine"], "enabled": true },
  { "name": "Meduza", "url": "https://meduza.io/rss/en/all", "lang": "en", "type": "news", "topics": ["politics"], "regions": [], "enabled": true },
  { "name": "Japan Times", "url": "https://www.japantimes.co.jp/feed/", "lang": "en", "type": "news", "topics": [], "regions": ["japan"], "enabled": true },
  { "name": "Nikkei Asia", "url": "https://asia.nikkei.com/rss/feed/nar", "lang": "en", "type": "news", "topics": ["economy"], "regions": ["japan"], "enabled": true },
  { "name": "Ars Technica", "url": "https://feeds.arstechnica.com/arstechnica/index", "lang": "en", "type": "news", "topics": ["tech"], "regions": [], "enabled": true },
  { "name": "The Verge", "url": "https://www.theverge.com/rss/index.xml", "lang": "en", "type": "news", "topics": ["tech"], "regions": [], "enabled": true },
  { "name": "TechCrunch", "url": "https://techcrunch.com/feed/", "lang": "en", "type": "news", "topics": ["tech"], "regions": [], "enabled": true },
  { "name": "MIT Technology Review", "url": "https://www.technologyreview.com/feed/", "lang": "en", "type": "news", "topics": ["tech"], "regions": [], "enabled": true },
  { "name": "OilPrice.com", "url": "https://oilprice.com/rss/main", "lang": "en", "type": "news", "topics": ["oil"], "regions": [], "enabled": true },
  { "name": "Rigzone", "url": "https://www.rigzone.com/news/rss/rigzone_latest.aspx", "lang": "en", "type": "news", "topics": ["oil"], "regions": [], "enabled": true },
  { "name": "Retail Dive", "url": "https://www.retaildive.com/feeds/news/", "lang": "en", "type": "news", "topics": ["oil"], "regions": [], "enabled": true },
  { "name": "CSP Daily News", "url": "https://www.cspdailynews.com/rss.xml", "lang": "en", "type": "news", "topics": ["oil"], "regions": [], "enabled": true },
  { "name": "ScienceDaily", "url": "https://www.sciencedaily.com/rss/top/science.xml", "lang": "en", "type": "news", "topics": ["science"], "regions": [], "enabled": true },
  { "name": "Nature", "url": "https://www.nature.com/nature.rss", "lang": "en", "type": "news", "topics": ["science"], "regions": [], "enabled": true },
  { "name": "New Scientist", "url": "https://www.newscientist.com/feed/home/", "lang": "en", "type": "news", "topics": ["science"], "regions": [], "enabled": true },
  { "name": "Phys.org", "url": "https://phys.org/rss-feed/", "lang": "en", "type": "news", "topics": ["science"], "regions": [], "enabled": true },
  { "name": "Reddit", "section": "r/worldnews", "url": "https://www.reddit.com/r/worldnews/.rss", "lang": "en", "type": "social", "topics": ["politics"], "regions": [], "enabled": true },
  { "name": "Reddit", "section": "r/economics", "url": "https://www.reddit.com/r/economics/.rss", "lang": "en", "type": "social", "topics": ["economy"], "regions": [], "enabled": true },
  { "name": "Reddit", "section": "r/technology", "url": "https://www.reddit.com/r/technology/.rss", "lang": "en", "type": "social", "topics": ["tech"], "regions": [], "enabled": true },
  { "name": "Reddit", "section": "r/artificial", "url": "https://www.reddit.com/r/artificial/.rss", "lang": "en", "type": "social", "topics": ["tech"], "regions": [], "enabled": true },
  { "name": "Reddit", "section": "r/energy", "url": "https://www.reddit.com/r/energy/.rss", "lang": "en", "type": "social", "topics": ["oil"], "regions": [], "enabled": true },
  { "name": "Reddit", "section": "r/brazil", "url": "https://www.reddit.com/r/brazil/.rss", "lang": "en", "type": "social", "topics": [], "regions": ["brazil"], "enabled": true },
  { "name": "Reddit", "section": "r/ukraine", "url": "https://www.reddit.com/r/ukraine/.rss", "lang": "en", "type": "social", "topics": [], "regions": ["ukraine"], "enabled": true },
  { "name": "Reddit", "section": "r/japan", "url": "https://www.reddit.com/r/japan/.rss", "lang": "en", "type": "social", "topics": [], "regions": ["japan"], "enabled": true },
  { "name": "Hacker News", "url": "https://hnrss.org/frontpage", "lang": "en", "type": "social", "topics": ["tech"], "regions": [], "enabled": true }
]
```

- [ ] **Step 8: Run the collector for real and fix broken sources**

Run: `npm run collect`
Expected: a line like `41/50 sources ok, 600 stories` and a new `data/` folder.

Then list failures:

```bash
node -e "const d=require('./data/news.json');d.sources.filter(s=>!s.ok).forEach(s=>console.log(s.name,'->',s.error))"
```

For each failing source: open its URL with `curl -sI -A "Mozilla/5.0" <url>`. If the outlet moved its feed, search for its current RSS URL and update `sources.json`; if it blocks automated readers (HTTP 403) or has no feed, set `"enabled": false`. Re-run `npm run collect` until every enabled source is ok or deliberately disabled. Note the disabled ones for the README.

- [ ] **Step 9: Check the horoscope source**

Run: `node -e "const d=require('./data/news.json');console.log(d.horoscope && Object.keys(d.horoscope.signs).length, d.horoscope && d.horoscope.signs.aries)"`
Expected: `12` followed by a sentence of horoscope text.
If it prints `null`: run `curl -s "https://horoscope-app-api.vercel.app/api/v1/get-horoscope/daily?sign=aries&day=TODAY"`. If the service is down or its JSON changed, update `urlFor` and the `body.data.horoscope_data` path in `collector/horoscope.js` to a working free daily horoscope JSON service, update the test body in `test/fetch.test.js` to match, and re-run `npm test`.

- [ ] **Step 10: Run the whole suite and commit**

Run: `npm test`
Expected: PASS, all tests.

```bash
git add collector/fetch.js collector/horoscope.js collector/collect.js sources.json test/fetch.test.js test/collect.test.js
git commit -m "feat: fetch feeds, horoscopes and write the news data files

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Page logic (shared with tests)

**Files:**
- Create: `lib.js`
- Test: `test/lib.test.js`

**Interfaces:**
- Consumes: `data` shape (groups with `label`, `topics`, `regions`, `items`, `published`).
- Produces (as `window.NewsLib` in the browser and `module.exports` in Node):
  - `COLUMNS: {id, name}[]` — economy, politics, tech, oil, science, trending (names per Global Constraints).
  - `LABEL_TEXT: {confirmed, 'now-confirmed', single, trending}`.
  - `matchesFilter(group, { region = 'all', query = '' }) -> boolean` (query matches title, summary or outlet of any item, case-insensitive).
  - `columnGroups(groups, columnId, filter) -> group[]`; `columnId` may also be `'search'` (all groups matching the filter). Trending column: only `label === 'trending'`, newest first. Topic columns: groups with that topic and label not `trending`; confirmed and now-confirmed first, then single, each newest first.
  - `badgeText(group) -> string` (`Confirmed · N outlets`, `Now confirmed · N outlets`, `Single source`, `Trending online`).
  - `ageText(iso, now = new Date()) -> string` (`just now`, `N min ago`, `N h ago`, `N d ago`).
  - `isStale(updatedIso, now = new Date()) -> boolean` (older than 60 minutes).
  - `buildBriefPrompt(groups, heading) -> string` (max 8 items per group).

- [ ] **Step 1: Write the failing test**

`test/lib.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../lib');

const NOW = new Date('2026-11-14T12:00:00Z');
const grp = (id, label, topics, regions, published, title = 'Story ' + id) => ({
  id, label, topics, regions, published, title, outlet: 'BBC', link: 'https://x/' + id, outletCount: 3,
  items: [{ title, summary: 'Summary of ' + id, link: 'https://x/' + id, outlet: 'BBC', lang: 'en', type: 'news', published }],
});
const groups = [
  grp('a', 'single', ['oil'], ['brazil'], '2026-11-14T11:00:00Z', 'Petrobras diesel'),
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
  assert.deepEqual(L.columnGroups(groups, 'oil', { region: 'brazil' }).map(g => g.id), ['a']);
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
  assert.equal(L.isStale('2026-11-14T10:59:00Z', NOW), true);
  assert.equal(L.isStale('2026-11-14T11:30:00Z', NOW), false);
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/lib.test.js`
Expected: FAIL with `Cannot find module '../lib'`.

- [ ] **Step 3: Implement lib.js**

```js
(function (root, factory) {
  const lib = factory();
  if (typeof module === 'object' && module.exports) module.exports = lib;
  else root.NewsLib = lib;
})(typeof self !== 'undefined' ? self : this, function () {
  const COLUMNS = [
    { id: 'economy', name: 'Economy' },
    { id: 'politics', name: 'Politics' },
    { id: 'tech', name: 'Tech / AI' },
    { id: 'oil', name: 'Oil & Retail' },
    { id: 'science', name: 'Science' },
    { id: 'trending', name: 'Trending online' },
  ];

  const LABEL_TEXT = {
    confirmed: 'Confirmed',
    'now-confirmed': 'Now confirmed',
    single: 'Single source',
    trending: 'Trending online, not confirmed by news outlets',
  };

  const RANK = { confirmed: 0, 'now-confirmed': 0, single: 1, trending: 2 };
  const newestFirst = (a, b) => b.published.localeCompare(a.published);

  function matchesFilter(g, { region = 'all', query = '' } = {}) {
    if (region !== 'all' && !g.regions.includes(region)) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return g.items.some(i => (i.title + ' ' + (i.summary || '') + ' ' + i.outlet).toLowerCase().includes(q));
  }

  function inColumn(g, col) {
    if (col === 'search') return true;
    if (col === 'trending') return g.label === 'trending';
    return g.label !== 'trending' && g.topics.includes(col);
  }

  function columnGroups(groups, col, filter = {}) {
    const list = groups.filter(g => inColumn(g, col) && matchesFilter(g, filter));
    if (col === 'trending' || col === 'search') return list.sort(newestFirst);
    return list.sort((a, b) => (RANK[a.label] - RANK[b.label]) || newestFirst(a, b));
  }

  function badgeText(g) {
    if (g.label === 'confirmed') return `Confirmed · ${g.outletCount} outlets`;
    if (g.label === 'now-confirmed') return `Now confirmed · ${g.outletCount} outlets`;
    if (g.label === 'trending') return 'Trending online';
    return 'Single source';
  }

  function ageText(iso, now = new Date()) {
    const min = Math.max(0, Math.round((now - new Date(iso)) / 60000));
    if (min < 1) return 'just now';
    if (min < 60) return min + ' min ago';
    const h = Math.round(min / 60);
    if (h < 24) return h + ' h ago';
    return Math.round(h / 24) + ' d ago';
  }

  function isStale(updatedIso, now = new Date()) {
    return now - new Date(updatedIso) > 60 * 60000;
  }

  function buildBriefPrompt(groups, heading) {
    const lines = [
      `Please give me a short briefing on: ${heading}.`,
      'Use the news items below. Say what happened, which facts are confirmed by several outlets and which come from a single source or only from social media, and point out where outlets disagree. Some items are in Spanish or Portuguese; answer in English.',
      '',
    ];
    groups.forEach((g, n) => {
      lines.push(`${n + 1}. ${g.title} [${LABEL_TEXT[g.label]}]`);
      g.items.slice(0, 8).forEach(i => {
        lines.push(`   - ${i.outlet} (${i.published.slice(0, 16).replace('T', ' ')} UTC): ${i.title}`);
        if (i.summary) lines.push(`     ${i.summary}`);
        lines.push(`     ${i.link}`);
      });
    });
    return lines.join('\n');
  }

  return { COLUMNS, LABEL_TEXT, matchesFilter, columnGroups, badgeText, ageText, isStale, buildBriefPrompt };
});
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test test/lib.test.js`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add lib.js test/lib.test.js
git commit -m "feat: page logic for columns, filters, badges and briefing prompts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: The page

**Files:**
- Create: `index.html`, `styles.css`, `app.js`

**Interfaces:**
- Consumes: `window.NEWS` (from `data/news.js`), `window.NewsLib` (Task 7).
- Produces: the visible page. Browser storage keys: `nc-region`, `nc-theme`, `nc-sign` (all wrapped in try/catch).

- [ ] **Step 1: Create index.html**

```html
<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>News Central</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;600&family=IBM+Plex+Sans+Condensed:wght@600;700&family=IBM+Plex+Mono:wght@500&display=swap">
<link rel="stylesheet" href="styles.css">
</head>
<body>
<header class="top">
  <div class="row">
    <h1 class="brand">News Central</h1>
    <span id="updated" class="updated"></span>
    <input id="search" type="search" placeholder="Search headlines" aria-label="Search headlines">
    <button id="theme" type="button" class="ghost">Dark</button>
  </div>
  <div class="row">
    <nav id="regions" class="chips" aria-label="Region"></nav>
    <div class="horoscope">
      <label for="sign">Horoscope</label>
      <select id="sign"></select>
      <span id="horoText" class="horo-text"></span>
    </div>
  </div>
</header>
<div id="stale" class="stale" role="status" hidden></div>
<nav id="tabs" class="tabs" aria-label="Columns"></nav>
<main id="columns" class="columns"></main>
<footer id="problems" class="problems"></footer>

<div id="empty" class="empty" hidden>
  <h2>No news collected yet</h2>
  <p>Open a terminal in this folder and run <code>npm run collect</code>, then reload this page. After that the scheduled task keeps it updated every 15 minutes.</p>
</div>

<div id="briefBox" class="brief-box" hidden>
  <div class="brief-card">
    <h2>Copy this into Claude</h2>
    <p>Copying did not work automatically. Select all the text below, copy it, and paste it into Claude.</p>
    <textarea id="briefText" readonly></textarea>
    <button id="briefClose" type="button">Close</button>
  </div>
</div>
<div id="toast" class="toast" role="status" hidden></div>

<script src="data/news.js"></script>
<script src="lib.js"></script>
<script src="app.js"></script>
</body>
</html>
```

- [ ] **Step 2: Create styles.css**

```css
/* Layout: trading-desk columns. Header with filters, then side-by-side topic columns; one column per screen on phones. */
:root {
  --bg: #f3f4f1;
  --panel: #ffffff;
  --ink: #1d2328;
  --muted: #66707a;
  --line: #d9ddd8;
  --accent: #0b5f75;
  --ok-bg: #dcf3e3; --ok-fg: #17663a;
  --one-bg: #e7eaee; --one-fg: #4d5862;
  --tr-bg: #fdeccc; --tr-fg: #8a5300;
  --now-bg: #d8ecff; --now-fg: #0d4f8b;
  --warn-bg: #fff3c4;
  --sans: "IBM Plex Sans", system-ui, "Segoe UI", sans-serif;
  --cond: "IBM Plex Sans Condensed", "Arial Narrow", system-ui, sans-serif;
  --mono: "IBM Plex Mono", Consolas, monospace;
  color-scheme: light;
}
:root[data-theme="dark"] {
  --bg: #12161a; --panel: #1b2026; --ink: #e6e9ec; --muted: #94a0ab; --line: #2c333b; --accent: #5cc3dd;
  --ok-bg: #173d27; --ok-fg: #8fe0ab; --one-bg: #2a3038; --one-fg: #b4bec8;
  --tr-bg: #45330f; --tr-fg: #ffcf7a; --now-bg: #153553; --now-fg: #9fd0ff; --warn-bg: #4a3f12;
  color-scheme: dark;
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body { margin: 0; height: 100%; }
body { background: var(--bg); color: var(--ink); font: 14px/1.4 var(--sans); display: flex; flex-direction: column; }
button, input, select { font: inherit; color: inherit; }
a { color: inherit; }

.top { background: var(--panel); border-bottom: 1px solid var(--line); padding: 10px max(16px, env(safe-area-inset-left, 0px)) 8px; display: flex; flex-direction: column; gap: 8px; }
.row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.brand { font: 700 1.35rem var(--cond); letter-spacing: .02em; margin: 0; }
.updated { font: 500 .78rem var(--mono); color: var(--muted); }
#search { margin-left: auto; min-width: 0; flex: 0 1 260px; padding: 6px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); }
.ghost { background: none; border: 1px solid var(--line); border-radius: 6px; padding: 5px 10px; cursor: pointer; }
.chips { display: flex; gap: 6px; flex-wrap: wrap; }
.chip { border: 1px solid var(--line); background: none; border-radius: 999px; padding: 3px 11px; cursor: pointer; font-size: .85rem; }
.chip[aria-pressed="true"] { background: var(--ink); color: var(--panel); border-color: var(--ink); }
.horoscope { margin-left: auto; display: flex; align-items: center; gap: 8px; font-size: .82rem; color: var(--muted); max-width: 100%; min-width: 0; }
.horoscope select { border: 1px solid var(--line); border-radius: 6px; background: var(--bg); padding: 2px 6px; }
.horo-text { color: var(--ink); max-width: 520px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: help; }

.stale { background: var(--warn-bg); padding: 8px 16px; font-weight: 600; }
.tabs { display: none; }
.columns { flex: 1; min-height: 0; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(290px, 1fr); overflow-x: auto; }
.col { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--line); }
.col-head { display: flex; align-items: baseline; gap: 8px; padding: 10px 14px 8px; border-bottom: 2px solid var(--ink); background: var(--bg); }
.col-head h2 { font: 700 .95rem var(--cond); text-transform: uppercase; letter-spacing: .08em; margin: 0; }
.col-head .count { font: 500 .75rem var(--mono); color: var(--muted); }
.col-head .brief-btn { margin-left: auto; }
.col-body { overflow-y: auto; padding: 4px 14px 24px; }
.col-empty { color: var(--muted); padding: 16px 0; }

.card { padding: 10px 0 11px; border-bottom: 1px solid var(--line); }
.card-top { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.badge { font: 600 .7rem var(--sans); padding: 1px 8px; border-radius: 4px; }
.badge.confirmed { background: var(--ok-bg); color: var(--ok-fg); }
.badge.now-confirmed { background: var(--now-bg); color: var(--now-fg); }
.badge.single { background: var(--one-bg); color: var(--one-fg); }
.badge.trending { background: var(--tr-bg); color: var(--tr-fg); }
.brief-btn { margin-left: auto; font-size: .72rem; font-weight: 600; color: var(--accent); background: none; border: 1px solid currentColor; border-radius: 4px; padding: 1px 7px; cursor: pointer; }
.headline { display: block; font-weight: 600; text-decoration: none; line-height: 1.3; }
.headline:hover { text-decoration: underline; }
.src { font-size: .78rem; color: var(--muted); margin-top: 3px; }
details { margin-top: 5px; font-size: .8rem; }
summary { cursor: pointer; color: var(--accent); }
details ul { margin: 6px 0 0; padding-left: 16px; display: flex; flex-direction: column; gap: 5px; }
details li span { color: var(--muted); }

.problems { padding: 10px 16px; font-size: .78rem; color: var(--muted); border-top: 1px solid var(--line); }
.empty { margin: 60px auto; max-width: 520px; padding: 0 16px; }
.brief-box { position: fixed; inset: 0; background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 10; }
.brief-card { background: var(--panel); border-radius: 10px; padding: 18px; width: 100%; max-width: 640px; display: flex; flex-direction: column; gap: 10px; }
.brief-card h2 { margin: 0; font: 700 1.1rem var(--cond); }
.brief-card textarea { min-height: 260px; width: 100%; font: .8rem var(--mono); background: var(--bg); border: 1px solid var(--line); border-radius: 6px; padding: 8px; }
.toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: var(--ink); color: var(--panel); padding: 8px 16px; border-radius: 999px; z-index: 11; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

@media (max-width: 720px) {
  #search { flex-basis: 100%; margin-left: 0; order: 5; }
  .horoscope { margin-left: 0; }
  .horo-text { max-width: 60vw; }
  .tabs { display: flex; gap: 4px; overflow-x: auto; padding: 6px 12px; background: var(--panel); border-bottom: 1px solid var(--line); }
  .tabs button { flex: none; border: 0; background: none; padding: 5px 10px; border-radius: 6px; font-weight: 600; font-size: .85rem; color: var(--muted); cursor: pointer; }
  .tabs button[aria-current="true"] { background: var(--ink); color: var(--panel); }
  .columns { grid-auto-columns: 100%; scroll-snap-type: x mandatory; }
  .col { scroll-snap-align: start; border-right: 0; }
}
```

- [ ] **Step 3: Create app.js**

```js
(function () {
  const L = window.NewsLib;
  const DATA = window.NEWS;
  const $ = id => document.getElementById(id);

  const store = {
    get(k, d) { try { const v = localStorage.getItem('nc-' + k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('nc-' + k, v); } catch (e) {} },
  };

  const REGIONS = [['all', 'All'], ['brazil', 'Brazil'], ['ukraine', 'Ukraine'], ['europe', 'Europe'], ['japan', 'Japan'], ['us', 'US'], ['world', 'World']];
  const SIGNS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'];
  const state = { region: store.get('region', 'all'), query: '' };

  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null) n.setAttribute(k, v);
    }
    for (const kid of kids) if (kid != null) n.append(kid);
    return n;
  }

  /* Theme */
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    $('theme').textContent = t === 'dark' ? 'Light' : 'Dark';
    store.set('theme', t);
  }
  const prefersDark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(store.get('theme', prefersDark ? 'dark' : 'light'));
  $('theme').onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

  if (!DATA || !Array.isArray(DATA.groups)) {
    $('empty').hidden = false;
    document.querySelector('.top .row:last-child').hidden = true;
    return;
  }

  /* Toast and briefing hand-off */
  let toastTimer;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
  }
  function brief(groups, heading) {
    const text = L.buildBriefPrompt(groups, heading);
    const open = () => window.open('https://claude.ai/new', '_blank', 'noopener');
    const manual = () => { $('briefText').value = text; $('briefBox').hidden = false; $('briefText').select(); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => { toast('Copied. Paste it into Claude (Ctrl+V).'); open(); })
        .catch(manual);
    } else manual();
  }
  $('briefClose').onclick = () => { $('briefBox').hidden = true; };

  /* Header */
  function renderRegions() {
    const nav = $('regions'); nav.replaceChildren();
    for (const [id, name] of REGIONS) {
      nav.append(el('button', {
        type: 'button', class: 'chip', 'aria-pressed': String(state.region === id),
        onclick: () => { state.region = id; store.set('region', id); renderRegions(); renderColumns(); },
      }, name));
    }
  }
  function renderUpdated() {
    $('updated').textContent = 'Updated ' + L.ageText(DATA.updated);
    const stale = L.isStale(DATA.updated);
    $('stale').hidden = !stale;
    if (stale) $('stale').textContent = 'This news was last updated ' + L.ageText(DATA.updated) + '. The collector may not be running. Run setup-schedule.ps1 or npm run collect.';
  }
  function renderHoroscope() {
    const sel = $('sign');
    const h = DATA.horoscope;
    if (!h || !h.signs) { sel.closest('.horoscope').hidden = true; return; }
    if (!sel.options.length) {
      sel.append(el('option', { value: '' }, 'Pick your sign'));
      for (const s of SIGNS) sel.append(el('option', { value: s }, s[0].toUpperCase() + s.slice(1)));
      sel.value = store.get('sign', '');
      sel.onchange = () => { store.set('sign', sel.value); renderHoroscope(); };
    }
    const text = sel.value ? (h.signs[sel.value] || '') : '';
    $('horoText').textContent = text;
    $('horoText').title = text;
  }

  /* Columns */
  function card(g) {
    const items = g.items;
    const more = items.length > 8 ? el('li', null, `+${items.length - 8} more`) : null;
    const list = items.length > 1 ? el('details', null,
      el('summary', null, `All ${g.outletCount} outlets (${items.length} articles)`),
      el('ul', null, ...items.slice(0, 8).map(i => el('li', null,
        el('a', { href: i.link, target: '_blank', rel: 'noopener' }, i.title), ' ',
        el('span', null, `${i.outlet} · ${L.ageText(i.published)}`))), more)) : null;
    return el('article', { class: 'card' },
      el('div', { class: 'card-top' },
        el('span', { class: 'badge ' + g.label }, L.badgeText(g)),
        el('button', { type: 'button', class: 'brief-btn', onclick: () => brief([g], g.title) }, 'Brief me')),
      el('a', { class: 'headline', href: g.link, target: '_blank', rel: 'noopener', lang: items[0] && items[0].lang }, g.title),
      el('div', { class: 'src' }, `${g.outlet} · ${L.ageText(g.published)}`),
      list);
  }

  function visibleColumns() {
    return state.query.trim() ? [{ id: 'search', name: 'Search results' }].concat(L.COLUMNS) : L.COLUMNS;
  }

  function renderColumns() {
    const filter = { region: state.region, query: state.query };
    const main = $('columns'); const tabs = $('tabs');
    main.replaceChildren(); tabs.replaceChildren();
    visibleColumns().forEach((c, idx) => {
      const groups = L.columnGroups(DATA.groups, c.id, filter);
      const body = el('div', { class: 'col-body' });
      if (groups.length) groups.forEach(g => body.append(card(g)));
      else body.append(el('p', { class: 'col-empty' }, 'Nothing here for this filter.'));
      const head = el('div', { class: 'col-head' },
        el('h2', null, c.name), el('span', { class: 'count' }, String(groups.length)),
        groups.length ? el('button', { type: 'button', class: 'brief-btn', onclick: () => brief(groups.slice(0, 15), c.name + ' news today') }, 'Brief me') : null);
      const col = el('section', { class: 'col', id: 'col-' + c.id, 'aria-label': c.name }, head, body);
      main.append(col);
      tabs.append(el('button', { type: 'button', 'aria-current': String(idx === 0), onclick: () => col.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' }) }, c.name));
    });
  }
  // Highlight the visible tab while swiping on phones.
  $('columns').addEventListener('scroll', () => {
    const main = $('columns');
    const idx = Math.round(main.scrollLeft / Math.max(1, main.clientWidth));
    [...$('tabs').children].forEach((b, i) => b.setAttribute('aria-current', String(i === idx)));
  }, { passive: true });

  function renderProblems() {
    const bad = (DATA.sources || []).filter(s => !s.ok);
    const okN = (DATA.sources || []).length - bad.length;
    $('problems').textContent = bad.length
      ? `${okN} sources ok. Sources with problems: ` + bad.map(s => `${s.name} (${s.error})`).join('; ')
      : `All ${okN} sources ok.`;
  }

  let searchTimer;
  $('search').addEventListener('input', e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.query = e.target.value; renderColumns(); }, 200);
  });

  renderRegions(); renderUpdated(); renderHoroscope(); renderColumns(); renderProblems();
  setInterval(renderUpdated, 60000);
})();
```

- [ ] **Step 4: Check the page with real data**

Run: `npm run collect` (data from Task 6 is fine too), then `start index.html`.
Check, and fix anything that fails:
1. Six columns appear side by side; each has stories with coloured badges.
2. Region chips filter the columns; the choice survives a reload.
3. Typing `petrobras` in search adds a "Search results" column first.
4. "Brief me" on a card shows "Copied…" and opens claude.ai; pasting gives the prompt text.
5. Horoscope: pick a sign, text appears; reload keeps the sign.
6. Footer lists sources with problems (or "All N sources ok").
7. Dark/light switch works and is remembered.
8. Narrow the window below 720 px: tabs appear, one column per screen, swiping/scrolling moves between columns and the active tab follows.
9. Rename `data/news.js` temporarily: page shows "No news collected yet". Rename it back.

- [ ] **Step 5: Commit**

```bash
git add index.html styles.css app.js
git commit -m "feat: news page with topic columns, filters, briefing hand-off and horoscope

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Schedule and README

**Files:**
- Create: `setup-schedule.ps1`, `README.md`

**Interfaces:**
- Consumes: `collector/collect.js` CLI.
- Produces: a Windows scheduled task named `NewsCentral Collector` that runs every 15 minutes with no visible window; `run-hidden.vbs` generated next to the script (git-ignored).

- [ ] **Step 1: Create setup-schedule.ps1**

```powershell
# Creates (or with -Remove deletes) a scheduled task that collects news every 15 minutes, without a window.
param([switch]$Remove)

$TaskName = 'NewsCentral Collector'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

if ($Remove) {
    schtasks /Delete /TN $TaskName /F
    return
}

$Node = (Get-Command node -ErrorAction Stop).Source
$Vbs = Join-Path $Root 'run-hidden.vbs'
$Script = Join-Path $Root 'collector\collect.js'

$vbsText = @"
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "$Root"
sh.Run """$Node"" ""$Script""", 0, False
"@
Set-Content -Path $Vbs -Value $vbsText -Encoding ASCII

schtasks /Create /TN $TaskName /TR "wscript.exe `"$Vbs`"" /SC MINUTE /MO 15 /F
if ($LASTEXITCODE -eq 0) {
    schtasks /Run /TN $TaskName | Out-Null
    Write-Host "Scheduled '$TaskName' every 15 minutes. First run started."
}
```

- [ ] **Step 2: Ignore the generated launcher**

Append `run-hidden.vbs` to `.gitignore`:

```bash
printf 'run-hidden.vbs\n' >> .gitignore
```

- [ ] **Step 3: Install the schedule and verify**

Run: `powershell -ExecutionPolicy Bypass -File setup-schedule.ps1`
Expected: `SUCCESS: The scheduled task "NewsCentral Collector" has successfully been created.` then `Scheduled 'NewsCentral Collector' every 15 minutes. First run started.`

Verify: `schtasks /Query /TN "NewsCentral Collector"` shows the task with status `Ready` or `Running`. After about 30 seconds, `data/news.json` has a fresh modified time (`Get-Item data\news.json | Select LastWriteTime`). No console window appeared.

- [ ] **Step 4: Create README.md**

```markdown
# News Central

Personal news desk: latest headlines from free news feeds, grouped by topic and region, with labels showing how well each story is confirmed.

## Daily use

Double-click `index.html`. The news updates by itself every 15 minutes while you are logged in to Windows.

- Region buttons filter every column. Search adds a "Search results" column.
- Badges: **Confirmed** (3 or more outlets), **Now confirmed** (started on social media, now confirmed), **Single source**, **Trending online** (only on Reddit or Hacker News so far).
- **Brief me** copies the stories and a question for Claude, then opens claude.ai. Paste with Ctrl+V.
- Paywalled outlets (El País and others) open in your browser, where you are logged in.

## First-time setup

1. Install packages: `npm install`
2. Collect once: `npm run collect`
3. Start the 15-minute schedule: `powershell -ExecutionPolicy Bypass -File setup-schedule.ps1`

Remove the schedule: `powershell -ExecutionPolicy Bypass -File setup-schedule.ps1 -Remove`

## Changing sources

Edit `sources.json`. Each entry has the outlet `name` (feeds from the same outlet share a name, so they count once toward "confirmed"), an optional `section`, the feed `url`, `lang` (`en`, `es`, `pt`), `type` (`news` or `social`), default `topics` and `regions`, and `enabled`.
Topic and region keywords live in `collector/keywords.json`. A keyword ending in `*` matches any word starting with it.

## Tests

`npm test`
```

- [ ] **Step 5: Run everything once more and commit**

Run: `npm test`
Expected: PASS, all tests.

```bash
git add setup-schedule.ps1 README.md .gitignore
git commit -m "feat: 15-minute Windows schedule and README

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
