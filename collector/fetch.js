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
