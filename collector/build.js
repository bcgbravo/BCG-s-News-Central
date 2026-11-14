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
