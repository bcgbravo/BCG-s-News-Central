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
    const words = searchWords(query);
    if (!words.length) return true;
    const text = fold(g.items.map(i => i.title + ' ' + (i.summary || '') + ' ' + i.outlet).join(' '));
    return words.every(w => text.includes(w));
  }

  // Lower case, no accents, punctuation as spaces: "Sánchez's" -> "sanchez s".
  function fold(s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ');
  }

  // Every word must appear somewhere in the story, in any order. A plural "s" is dropped
  // so "elections" also finds "election"; part of a word still matches while typing.
  function searchWords(query) {
    return fold(query).split(' ').filter(Boolean).map(w => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w));
  }

  function inColumn(g, col) {
    if (col === 'search') return true;
    if (col === 'trending') return g.label === 'trending';
    if (g.label === 'trending') return false;
    // A story shows only under its main topic; older data without one uses every topic.
    return g.topic !== undefined ? g.topic === col : g.topics.includes(col);
  }

  function columnGroups(groups, col, filter = {}) {
    const list = groups.filter(g => inColumn(g, col) && matchesFilter(g, filter));
    if (col === 'trending' || col === 'search') list.sort(newestFirst);
    else list.sort((a, b) => (RANK[a.label] - RANK[b.label]) || newestFirst(a, b));
    return filter.region === 'latam' ? alternateBrazil(list) : list;
  }

  // Brazilian outlets are many and confirm each other, so under Latin America they would fill
  // the top of every column. Alternate Portuguese-led and other cards, each keeping its order.
  function alternateBrazil(list) {
    const pt = [], rest = [];
    for (const g of list) (leadFor(g, 'latam').lang === 'pt' ? pt : rest).push(g);
    const out = [];
    for (let i = 0; i < Math.max(pt.length, rest.length); i++) {
      if (i < rest.length) out.push(rest[i]);
      if (i < pt.length) out.push(pt[i]);
    }
    return out;
  }

  function badgeText(g) {
    // News outlets only (social sources do not count toward confirmation); older data has only outletCount.
    const n = g.newsOutletCount != null ? g.newsOutletCount : g.outletCount;
    if (g.label === 'confirmed') return `Confirmed · ${n} outlets`;
    if (g.label === 'now-confirmed') return `Now confirmed · ${n} outlets`;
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
    // 90 min: the online copy updates every 30 min and GitHub can start a run late.
    return now - new Date(updatedIso) > 90 * 60000;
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

  // Under the Latin America filter, show a story's headline from a Portuguese outlet when one
  // covers it, else from a Spanish one; otherwise the usual lead headline.
  const LOCAL_LANGS = { latam: ['pt', 'es'] };
  function leadFor(g, region) {
    for (const lang of LOCAL_LANGS[region] || []) {
      const i = g.items.find(x => x.lang === lang && x.type !== 'social');
      if (i) return { title: i.title, link: i.link, outlet: i.outlet, published: i.published, lang: i.lang };
    }
    const first = g.items[0];
    return { title: g.title, link: g.link, outlet: g.outlet, published: g.published, lang: first && first.lang };
  }

  return { COLUMNS, LABEL_TEXT, matchesFilter, columnGroups, badgeText, ageText, isStale, buildBriefPrompt, leadFor };
});
