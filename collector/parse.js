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

function isWebUrl(s) {
  try { const u = new URL(s); return u.protocol === 'http:' || u.protocol === 'https:'; } catch { return false; }
}

// published is an ISO string, or null when the feed gives no usable date (the collector fills it in).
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
      const published = toIso(text(rawDate));
      return {
        id: crypto.createHash('sha1').update(link || title).digest('hex').slice(0, 12),
        title, summary, link,
        outlet: source.name, lang: source.lang, type: source.type,
        published, topics: [], regions: [],
      };
    })
    .filter(i => i.title && isWebUrl(i.link));
}

module.exports = { parseFeed, stripHtml };
