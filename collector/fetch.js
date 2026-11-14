const { parseFeed } = require('./parse');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) NewsCentral/1.0 (personal news reader)';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function fetchSource(source, { timeoutMs = 15000, fetchImpl = fetch, now = new Date(), retryDelayMs = 1000 } = {}) {
  const request = () => fetchImpl(source.url, {
    headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  try {
    let res;
    try {
      res = await request();
    } catch (e) {
      // Retry once on a network error, but not on a timeout.
      if (e && e.name === 'TimeoutError') throw e;
      await sleep(retryDelayMs);
      res = await request();
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const xml = await res.text();
    return { source, ok: true, items: parseFeed(xml, source, now), error: null };
  } catch (e) {
    const error = e && e.name === 'TimeoutError' ? 'Timed out' : (e && e.message) || String(e);
    return { source, ok: false, items: [], error };
  }
}

module.exports = { fetchSource };
