// Market and economy indicators for the tile strip on the page.
// Quotes (stocks, oil, currencies) are refreshed every run; weekly pump prices and
// monthly inflation are fetched once a day. A tile that fails keeps its previous value.

const QUOTES = [
  { id: 'spx', group: 'Stocks', name: 'S&P 500', symbol: '^GSPC', decimals: 0 },
  { id: 'nasdaq', group: 'Stocks', name: 'Nasdaq', symbol: '^IXIC', decimals: 0 },
  { id: 'ibov', group: 'Stocks', name: 'Ibovespa', symbol: '^BVSP', decimals: 0 },
  { id: 'nikkei', group: 'Stocks', name: 'Nikkei 225', symbol: '^N225', decimals: 0 },
  { id: 'stoxx', group: 'Stocks', name: 'Euro Stoxx 50', symbol: '^STOXX50E', decimals: 0 },
  { id: 'brent', group: 'Oil', name: 'Brent', symbol: 'BZ=F', decimals: 2, unit: '$' },
  { id: 'wti', group: 'Oil', name: 'WTI', symbol: 'CL=F', decimals: 2, unit: '$' },
  { id: 'usdbrl', group: 'Currencies', name: 'USD/BRL', symbol: 'BRL=X', decimals: 4 },
  { id: 'usdjpy', group: 'Currencies', name: 'USD/JPY', symbol: 'JPY=X', decimals: 2 },
  { id: 'eurusd', group: 'Currencies', name: 'EUR/USD', symbol: 'EURUSD=X', decimals: 4 },
];
const WEEKLY = [
  { id: 'gasoline', group: 'US pump prices', name: 'Gasoline', series: 'GASREGW', decimals: 3, unit: '$/gal' },
  { id: 'diesel', group: 'US pump prices', name: 'Diesel', series: 'GASDESW', decimals: 3, unit: '$/gal' },
];
const INFLATION = [
  { id: 'cpi-us', group: 'Inflation', name: 'US CPI', series: 'CPIAUCSL', source: 'fred' },
  { id: 'cpi-ez', group: 'Inflation', name: 'Euro area', series: 'CP0000EZ19M086NEST', source: 'fred' },
  { id: 'cpi-br', group: 'Inflation', name: 'Brazil IPCA', series: '13522', source: 'bcb' },
];

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) NewsCentral/1.0 (personal news reader)';
const yahooUrl = s => `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?range=1mo&interval=1d`;
const yahooPage = s => `https://finance.yahoo.com/quote/${encodeURIComponent(s)}`;
const fredUrl = s => `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${s}`;
const fredPage = s => `https://fred.stlouisfed.org/series/${s}`;
const bcbUrl = s => `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${s}/dados/ultimos/6?formato=json`;
const BCB_PAGE = 'https://www.ibge.gov.br/explica/inflacao.php';

async function get(fetchImpl, url, kind) {
  const res = await fetchImpl(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return kind === 'json' ? res.json() : res.text();
}

function parseYahoo(body) {
  const r = body && body.chart && body.chart.result && body.chart.result[0];
  if (!r) throw new Error('No quote data');
  const closes = ((r.indicators && r.indicators.quote && r.indicators.quote[0].close) || []).filter(v => typeof v === 'number');
  const value = typeof r.meta.regularMarketPrice === 'number' ? r.meta.regularMarketPrice : closes[closes.length - 1];
  if (typeof value !== 'number' || closes.length < 2) throw new Error('No quote data');
  return { value, prev: closes[closes.length - 2], spark: closes.slice(-5) };
}

function parseFredCsv(text) {
  return String(text).trim().split(/\r?\n/).slice(1)
    .map(line => line.split(','))
    .filter(([d, v]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && v !== '.' && !isNaN(parseFloat(v)))
    .map(([d, v]) => [d, parseFloat(v)]);
}

function yoySeries(rows) {
  const byDate = new Map(rows);
  const out = [];
  for (const [d, v] of rows) {
    const yearAgo = (parseInt(d.slice(0, 4), 10) - 1) + d.slice(4);
    if (byDate.has(yearAgo)) out.push([d, (v / byDate.get(yearAgo) - 1) * 100]);
  }
  return out;
}

function seriesTile(def, rows, link, decimals) {
  if (rows.length < 2) throw new Error('Not enough data');
  const [asOf, value] = rows[rows.length - 1];
  const prev = rows[rows.length - 2][1];
  return { id: def.id, group: def.group, name: def.name, value, change: value - prev, changePct: null,
    decimals, unit: def.unit || '%', asOf, spark: rows.slice(-6).map(r => r[1]), link };
}

async function quoteTile(def, fetchImpl) {
  const q = parseYahoo(await get(fetchImpl, yahooUrl(def.symbol), 'json'));
  return { id: def.id, group: def.group, name: def.name, value: q.value, change: q.value - q.prev,
    changePct: (q.value / q.prev - 1) * 100, decimals: def.decimals, unit: def.unit || '', asOf: null,
    spark: q.spark, link: yahooPage(def.symbol) };
}

async function weeklyTile(def, fetchImpl) {
  const rows = parseFredCsv(await get(fetchImpl, fredUrl(def.series), 'text'));
  return seriesTile(def, rows, fredPage(def.series), def.decimals);
}

async function inflationTile(def, fetchImpl) {
  if (def.source === 'bcb') {
    const body = await get(fetchImpl, bcbUrl(def.series), 'json');
    const rows = body.map(r => {
      const [dd, mm, yyyy] = r.data.split('/');
      return [`${yyyy}-${mm}-${dd}`, parseFloat(r.valor)];
    }).filter(r => !isNaN(r[1]));
    return seriesTile(def, rows, BCB_PAGE, 1);
  }
  const rows = yoySeries(parseFredCsv(await get(fetchImpl, fredUrl(def.series), 'text')));
  return seriesTile(def, rows, fredPage(def.series), 1);
}

async function getMarkets(prev, now = new Date(), fetchImpl = fetch) {
  const today = now.toISOString().slice(0, 10);
  const prevTiles = new Map(((prev && prev.tiles) || []).map(t => [t.id, t]));
  const refreshSlow = !prev || prev.slowDate !== today;
  const errors = [];

  const jobs = QUOTES.map(def => [def, () => quoteTile(def, fetchImpl), true])
    .concat(WEEKLY.map(def => [def, () => weeklyTile(def, fetchImpl), refreshSlow]))
    .concat(INFLATION.map(def => [def, () => inflationTile(def, fetchImpl), refreshSlow]));

  const tiles = await Promise.all(jobs.map(async ([def, load, refresh]) => {
    const old = prevTiles.get(def.id);
    if (!refresh && old) return old;
    try {
      return await load();
    } catch (e) {
      errors.push(`${def.name} (${(e && e.message) || e})`);
      return old ? { ...old, stale: true } : null;
    }
  }));

  const slowOk = !refreshSlow || !errors.some(e => WEEKLY.concat(INFLATION).some(d => e.startsWith(d.name + ' (')));
  return {
    updated: now.toISOString(),
    slowDate: slowOk ? today : (prev && prev.slowDate) || null,
    tiles: tiles.filter(Boolean),
    errors,
  };
}

module.exports = { getMarkets, parseYahoo, parseFredCsv, yoySeries, QUOTES, WEEKLY, INFLATION };
