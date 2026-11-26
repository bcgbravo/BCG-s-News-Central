const { tagItem, normalize, matchesAny } = require('./tag');
const { groupItems } = require('./group');
const { labelGroups } = require('./label');

const KEEP_MS = 48 * 3600 * 1000;

function union(items, key) {
  const s = new Set();
  for (const i of items) for (const v of i[key] || []) s.add(v);
  return [...s];
}

// A source's home region (e.g. Folha = Latin America) counts for a story only when every
// article in it carries that region; if outlets from elsewhere cover it, it is not local news.
function groupRegions(items) {
  const s = new Set();
  for (const i of items) {
    for (const r of i.regions || []) if (!i.homeRegion || items.every(j => (j.regions || []).includes(r))) s.add(r);
  }
  if (s.size === 0) s.add('world');
  return [...s];
}

// One main topic per story, so a card shows in one column only. Each item tagged with a topic
// scores a point for it, and a headline naming the topic scores another. A tie goes to the topic
// listed first in keywords.json (the column order).
function mainTopic(items, keywords) {
  let best = null;
  let bestScore = 0;
  for (const [id, list] of Object.entries(keywords.topics || {})) {
    let score = 0;
    for (const i of items) {
      if ((i.topics || []).includes(id)) score++;
      if (matchesAny(normalize(i.title), list)) score++;
    }
    if (score > bestScore) { best = id; bestScore = score; }
  }
  return best;
}

function buildData({ results, keywords, state, now = new Date(), horoscope = null }) {
  const cutoff = now.getTime() - KEEP_MS;
  const nowIso = now.toISOString();
  // A future date is clamped to now on first sight, and stays at that first-seen time afterwards.
  const clamp = (iso, firstSeen) => (Date.parse(iso) > now.getTime() ? firstSeen : iso);

  // Items kept from earlier runs (state.items), keyed by link.
  const prev = new Map();
  // Items saved before the Brazil filter became Latin America carry the old region id.
  // Saved items are tagged again each run, so keyword and source changes apply to them too.
  const sourceOf = new Map(results.map(r => [r.source.name, r.source]));
  for (const it of (state && state.items) || []) {
    if (!it || !it.link) continue;
    const src = sourceOf.get(it.outlet);
    const fresh = tagItem(it, keywords, { regions: src ? src.regions : [] });
    prev.set(it.link, { ...it, topics: [...new Set([...(it.topics || []), ...fresh.topics])], regions: fresh.regions, homeRegion: fresh.homeRegion });
  }

  // Fresh items win for content; firstSeen is the earliest run that saw the link.
  // Items with no feed date use firstSeen.
  const merged = new Map();
  for (const r of results) {
    if (!r.ok) continue;
    for (const it of r.items) {
      if (merged.has(it.link)) continue;
      const old = prev.get(it.link);
      const firstSeen = old && old.firstSeen && old.firstSeen < nowIso ? old.firstSeen : nowIso;
      const tagged = tagItem(it, keywords, r.source);
      merged.set(it.link, { ...tagged, published: clamp(it.published || firstSeen, firstSeen), firstSeen });
    }
  }
  for (const [link, it] of prev) {
    if (!merged.has(link)) merged.set(link, { ...it, published: clamp(it.published || it.firstSeen || nowIso, it.firstSeen || nowIso) });
  }

  // Keep 48 h; also drop repeats of the same headline from the same outlet (e.g. two BBC sections).
  const items = [];
  const seenTitle = new Set();
  for (const it of merged.values()) {
    if (!(Date.parse(it.published) >= cutoff)) continue;
    const key = it.outlet + '|' + normalize(it.title);
    if (seenTitle.has(key)) continue;
    seenTitle.add(key);
    items.push(it);
  }

  const { groups, state: newState } = labelGroups(groupItems(items), state, now);
  newState.items = items;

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
        topic: mainTopic(g.items, keywords),
        topics: union(g.items, 'topics'),
        regions: groupRegions(g.items),
        outletCount: g.outletCount,
        newsOutletCount: g.newsOutletCount,
        items: byNewest.map(({ id, topics, regions, firstSeen, homeRegion, ...rest }) => rest),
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
