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
