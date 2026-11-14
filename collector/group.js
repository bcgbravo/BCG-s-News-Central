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
      if (g.outlets.has(it.outlet)) continue;
      let shared = 0;
      for (const w of terms) if (g.firstTerms.has(w)) shared++;
      const score = shared / Math.max(1, Math.min(terms.size, g.firstTerms.size));
      if (shared >= 2 && score >= 0.4 && score > bestScore) { best = g; bestScore = score; }
    }
    if (best) {
      best.items.push(it);
      best.outlets.add(it.outlet);
      best.newest = Math.max(best.newest, t);
    } else {
      groups.push({ id: it.id, items: [it], firstTerms: terms, outlets: new Set([it.outlet]), newest: t });
    }
  }
  return groups.map(g => ({ id: g.id, items: g.items }));
}

module.exports = { keyTerms, groupItems };
