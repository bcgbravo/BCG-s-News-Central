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
  for (const [id, list] of Object.entries(keywords.topics || {})) if (matchesAny(text, list)) topics.add(id);
  const regions = new Set();
  for (const [id, list] of Object.entries(keywords.regions || {})) if (matchesAny(text, list)) regions.add(id);
  // A source's home region applies unless the story is clearly about somewhere else
  // (it names another region and not the home one), e.g. a Brazilian paper covering Nvidia.
  // homeRegion marks that the region came from the source, not from the text.
  const homeRegion = regions.size === 0 && (source.regions || []).length > 0;
  if (homeRegion) for (const r of source.regions) regions.add(r);
  if (regions.size === 0) regions.add('world');
  return { ...item, topics: [...topics], regions: [...regions], homeRegion };
}

module.exports = { tagItem, normalize, matchesAny };
