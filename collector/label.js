const CONFIRM_OUTLETS = 3;
const STATE_KEEP_MS = 72 * 3600 * 1000;

// state.trending maps item id -> when that item was first seen in a social-only (trending) group.
// A group is now-confirmed when 3+ news outlets carry it and any of its items was recorded that way.
function labelGroups(groups, state = { trending: {} }, now = new Date()) {
  const trending = { ...((state && state.trending) || {}) };
  const labeled = groups.map(g => {
    const news = new Set(g.items.filter(i => i.type === 'news').map(i => i.outlet));
    const all = new Set(g.items.map(i => i.outlet));
    let label;
    if (news.size >= CONFIRM_OUTLETS) label = g.items.some(i => trending[i.id]) ? 'now-confirmed' : 'confirmed';
    else if (news.size === 0) {
      label = 'trending';
      for (const i of g.items) if (!trending[i.id]) trending[i.id] = now.toISOString();
    } else label = 'single';
    return { ...g, label, outletCount: all.size, newsOutletCount: news.size };
  });
  const cutoff = now.getTime() - STATE_KEEP_MS;
  for (const [id, seen] of Object.entries(trending)) if (Date.parse(seen) < cutoff) delete trending[id];
  return { groups: labeled, state: { ...state, trending } };
}

module.exports = { labelGroups, CONFIRM_OUTLETS };
