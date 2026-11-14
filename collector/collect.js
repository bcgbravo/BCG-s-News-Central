const fs = require('fs');
const path = require('path');
const { fetchSource } = require('./fetch');
const { getHoroscopes } = require('./horoscope');
const { getMarkets } = require('./markets');
const { buildData } = require('./build');

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeAtomic(file, text) {
  fs.writeFileSync(file + '.tmp', text);
  fs.renameSync(file + '.tmp', file);
}

async function run({ root, dataDir, fetchImpl = fetch, now = new Date() }) {
  const sources = readJson(path.join(root, 'sources.json'), []).filter(s => s.enabled !== false);
  const keywords = readJson(path.join(root, 'collector', 'keywords.json'), { topics: {}, regions: {} });
  const state = readJson(path.join(dataDir, 'state.json'), { trending: {} });
  const prev = readJson(path.join(dataDir, 'news.json'), null);

  const results = await Promise.all(sources.map(s => fetchSource(s, { fetchImpl, now })));
  const okCount = results.filter(r => r.ok).length;
  if (okCount === 0) return { written: false, okCount, total: sources.length, stories: 0 };

  const horoscope = await getHoroscopes(prev && prev.horoscope, now, fetchImpl);
  const { data, state: newState } = buildData({ results, keywords, state, now, horoscope });
  data.markets = await getMarkets(prev && prev.markets, now, fetchImpl);

  fs.mkdirSync(dataDir, { recursive: true });
  const json = JSON.stringify(data);
  writeAtomic(path.join(dataDir, 'news.json'), json);
  writeAtomic(path.join(dataDir, 'news.js'), 'window.NEWS = ' + json + ';\n');
  writeAtomic(path.join(dataDir, 'state.json'), JSON.stringify(newState));
  return { written: true, okCount, total: sources.length, stories: data.groups.length };
}

if (require.main === module) {
  const root = path.join(__dirname, '..');
  run({ root, dataDir: path.join(root, 'data') })
    .then(r => {
      if (r.written) console.log(`${r.okCount}/${r.total} sources ok, ${r.stories} stories`);
      else { console.error(`All ${r.total} sources failed; kept previous data.`); process.exitCode = 1; }
    })
    .catch(e => { console.error(e); process.exitCode = 1; });
}

module.exports = { run };
