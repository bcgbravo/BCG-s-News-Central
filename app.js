(function () {
  const L = window.NewsLib;
  const DATA = window.NEWS;
  const $ = id => document.getElementById(id);

  const store = {
    get(k, d) { try { const v = localStorage.getItem('nc-' + k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('nc-' + k, v); } catch (e) {} },
  };

  const REGIONS = [['all', 'All'], ['latam', 'Latin America'], ['ukraine', 'Ukraine'], ['europe', 'Europe'], ['japan', 'Japan'], ['us', 'US'], ['world', 'World']];
  const SIGNS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'];
  // 'brazil' was the earlier name of the Latin America filter.
  const storedRegion = store.get('region', 'all');
  const savedRegion = storedRegion === 'brazil' ? 'latam' : storedRegion;
  const state = { region: REGIONS.some(([id]) => id === savedRegion) ? savedRegion : 'all', query: '' };

  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null) n.setAttribute(k, v);
    }
    for (const kid of kids) if (kid != null) n.append(kid);
    return n;
  }

  /* Theme */
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    $('theme').textContent = t === 'dark' ? 'Light' : 'Dark';
    store.set('theme', t);
  }
  const prefersDark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(store.get('theme', prefersDark ? 'dark' : 'light'));
  $('theme').onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

  if (!DATA || !Array.isArray(DATA.groups)) {
    $('empty').hidden = false;
    document.querySelector('.top .row:last-child').hidden = true;
    return;
  }

  /* Toast and briefing hand-off */
  let toastTimer;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
  }
  function brief(groups, heading) {
    const text = L.buildBriefPrompt(groups, heading);
    const open = () => window.open('https://claude.ai/new', '_blank', 'noopener');
    const manual = () => { $('briefText').value = text; $('briefBox').hidden = false; $('briefText').select(); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => { toast('Copied. Paste it into Claude (Ctrl+V).'); open(); })
        .catch(manual);
    } else manual();
  }
  $('briefClose').onclick = () => { $('briefBox').hidden = true; };

  /* Header */
  function renderRegions() {
    const nav = $('regions'); nav.replaceChildren();
    for (const [id, name] of REGIONS) {
      nav.append(el('button', {
        type: 'button', class: 'chip', 'aria-pressed': String(state.region === id),
        onclick: () => { state.region = id; store.set('region', id); renderRegions(); renderColumns(); },
      }, name));
    }
  }
  function renderUpdated() {
    $('updated').textContent = 'Updated ' + L.ageText(DATA.updated);
    const stale = L.isStale(DATA.updated);
    $('stale').hidden = !stale;
    if (stale) $('stale').textContent = 'This news was last updated ' + L.ageText(DATA.updated) + '. Press F5 to reload. If this message stays, the collector may not be running — see README.';
  }
  function renderHoroscope() {
    const sel = $('sign');
    const h = DATA.horoscope;
    if (!h || !h.signs) { sel.closest('.horoscope').hidden = true; return; }
    if (!sel.options.length) {
      sel.append(el('option', { value: '' }, 'Pick your sign'));
      for (const s of SIGNS) sel.append(el('option', { value: s }, s[0].toUpperCase() + s.slice(1)));
      sel.value = store.get('sign', '');
      sel.onchange = () => { store.set('sign', sel.value); renderHoroscope(); };
    }
    const sign = sel.value;
    const text = sign ? (h.signs[sign] || '') : '';
    const info = SIGN_INFO[sign];
    $('horoOpen').hidden = !text;
    if (!text) return;
    const name = sign[0].toUpperCase() + sign.slice(1);
    $('horoOpen').textContent = `${info.glyph} Read today's`;
    $('horoGlyph').textContent = info.glyph;
    $('horoTitle').textContent = name;
    $('horoMeta').textContent = `${info.dates} · ${new Date(h.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}`;
    $('horoText').textContent = text;
  }
  const SIGN_INFO = {
    aries: { glyph: '♈︎', dates: 'Mar 21 – Apr 19' }, taurus: { glyph: '♉︎', dates: 'Apr 20 – May 20' },
    gemini: { glyph: '♊︎', dates: 'May 21 – Jun 20' }, cancer: { glyph: '♋︎', dates: 'Jun 21 – Jul 22' },
    leo: { glyph: '♌︎', dates: 'Jul 23 – Aug 22' }, virgo: { glyph: '♍︎', dates: 'Aug 23 – Sep 22' },
    libra: { glyph: '♎︎', dates: 'Sep 23 – Oct 22' }, scorpio: { glyph: '♏︎', dates: 'Oct 23 – Nov 21' },
    sagittarius: { glyph: '♐︎', dates: 'Nov 22 – Dec 21' }, capricorn: { glyph: '♑︎', dates: 'Dec 22 – Jan 19' },
    aquarius: { glyph: '♒︎', dates: 'Jan 20 – Feb 18' }, pisces: { glyph: '♓︎', dates: 'Feb 19 – Mar 20' },
  };
  function closeHoro() { $('horoBox').hidden = true; $('horoOpen').focus(); }
  $('horoOpen').onclick = () => { $('horoBox').hidden = false; $('horoClose').focus(); };
  $('horoClose').onclick = closeHoro;
  $('horoBox').addEventListener('click', e => { if (e.target === $('horoBox')) closeHoro(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('horoBox').hidden) closeHoro(); });

  /* Columns */
  function card(g) {
    const items = g.items;
    const lead = L.leadFor(g, state.region);
    const more = items.length > 8 ? el('li', null, `+${items.length - 8} more`) : null;
    const list = items.length > 1 ? el('details', null,
      el('summary', null, `All ${g.outletCount} outlets (${items.length} articles)`),
      el('ul', null, ...items.slice(0, 8).map(i => el('li', null,
        el('a', { href: i.link, target: '_blank', rel: 'noopener' }, i.title), ' ',
        el('span', null, `${i.outlet} · ${L.ageText(i.published)}`))), more)) : null;
    return el('article', { class: 'card' },
      el('div', { class: 'card-top' },
        el('span', { class: 'badge ' + g.label }, L.badgeText(g)),
        el('button', { type: 'button', class: 'brief-btn', onclick: () => brief([g], g.title) }, 'Brief me')),
      el('a', { class: 'headline', href: lead.link, target: '_blank', rel: 'noopener', lang: lead.lang }, lead.title),
      el('div', { class: 'src' }, `${lead.outlet} · ${L.ageText(lead.published)}`),
      list);
  }

  function visibleColumns() {
    return state.query.trim() ? [{ id: 'search', name: 'Search results' }].concat(L.COLUMNS) : L.COLUMNS;
  }

  function renderColumns() {
    const filter = { region: state.region, query: state.query };
    const main = $('columns'); const tabs = $('tabs');
    main.replaceChildren(); tabs.replaceChildren();
    visibleColumns().forEach((c, idx) => {
      const groups = L.columnGroups(DATA.groups, c.id, filter);
      const body = el('div', { class: 'col-body' });
      if (groups.length) groups.forEach(g => body.append(card(g)));
      else body.append(el('p', { class: 'col-empty' }, 'Nothing here for this filter.'));
      const head = el('div', { class: 'col-head' },
        el('h2', null, c.name), el('span', { class: 'count' }, String(groups.length)),
        groups.length ? el('button', { type: 'button', class: 'brief-btn', onclick: () => brief(groups.slice(0, 15), c.name + ' news today') }, 'Brief me') : null);
      const col = el('section', { class: 'col', id: 'col-' + c.id, 'aria-label': c.name }, head, body);
      main.append(col);
      tabs.append(el('button', { type: 'button', 'aria-current': String(idx === 0), onclick: () => col.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' }) }, c.name));
    });
  }
  // Highlight the visible tab while swiping on phones.
  $('columns').addEventListener('scroll', () => {
    const main = $('columns');
    const idx = Math.round(main.scrollLeft / Math.max(1, main.clientWidth));
    [...$('tabs').children].forEach((b, i) => b.setAttribute('aria-current', String(i === idx)));
  }, { passive: true });

  function renderProblems() {
    const bad = (DATA.sources || []).filter(s => !s.ok);
    const okN = (DATA.sources || []).length - bad.length;
    const marketErrors = (DATA.markets && DATA.markets.errors) || [];
    $('problems').textContent = (bad.length
      ? `${okN} sources ok. Sources with problems: ` + bad.map(s => `${s.name} (${s.error})`).join('; ')
      : `All ${okN} sources ok.`) + (marketErrors.length ? ' Market data not updated: ' + marketErrors.join('; ') + '.' : '');
  }

  /* Markets and economy strip */
  const SVG = 'http://www.w3.org/2000/svg';
  function spark(values, cls) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 60 18'); svg.setAttribute('class', 'spark ' + cls); svg.setAttribute('aria-hidden', 'true');
    if (!values || values.length < 2) return svg;
    const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
    const pts = values.map((v, i) => [(i / (values.length - 1)) * 58 + 1, 16 - ((v - lo) / span) * 14 + 0]);
    const line = document.createElementNS(SVG, 'polyline');
    line.setAttribute('points', pts.map(p => p.map(n => n.toFixed(1)).join(',')).join(' '));
    const dot = document.createElementNS(SVG, 'circle');
    const [lx, ly] = pts[pts.length - 1];
    dot.setAttribute('cx', lx.toFixed(1)); dot.setAttribute('cy', ly.toFixed(1)); dot.setAttribute('r', '1.8');
    svg.append(line, dot);
    return svg;
  }
  const fmt = (v, d) => v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
  function monthLabel(iso) {
    return new Date(iso + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  }
  function tile(t) {
    const dir = t.change > 0 ? 'up' : t.change < 0 ? 'down' : 'flat';
    const isRate = t.unit === '%';
    const value = isRate ? fmt(t.value, t.decimals) + '%'
      : (t.unit === '$' || t.unit === '$/gal' ? '$' : '') + fmt(t.value, t.decimals);
    const arrow = dir === 'up' ? '▲' : dir === 'down' ? '▼' : '■';
    const changeText = isRate ? `${arrow} ${fmt(Math.abs(t.change), 2)} pt`
      : t.changePct != null ? `${arrow} ${fmt(Math.abs(t.changePct), 2)}%`
      : `${arrow} ${fmt(Math.abs(t.change), t.decimals)}`;
    const note = t.asOf ? (isRate ? monthLabel(t.asOf) : 'week of ' + new Date(t.asOf + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))
      : (t.unit === '$/gal' ? '' : 'vs. prev. close');
    // Only stock moves get good/bad colours; for prices, rates and inflation the direction is shown neutrally.
    const tone = t.group === 'Stocks' ? dir : 'neutral';
    return el('a', { class: 'tile' + (t.stale ? ' stale-tile' : ''), href: t.link, target: '_blank', rel: 'noopener',
      title: t.stale ? 'Could not refresh — showing the last value' : 'Open source' },
      el('span', { class: 'tile-name' }, t.name),
      el('span', { class: 'tile-value' }, value),
      el('span', { class: 'tile-row' }, el('span', { class: 'tile-change ' + tone }, changeText), spark(t.spark, tone)),
      el('span', { class: 'tile-note' }, t.stale ? 'not updated' : note));
  }
  function renderMarkets() {
    const m = DATA.markets;
    if (!m || !m.tiles || !m.tiles.length) return;
    const strip = $('markets');
    const groups = [];
    for (const t of m.tiles) {
      let g = groups.find(x => x.name === t.group);
      if (!g) groups.push(g = { name: t.group, tiles: [] });
      g.tiles.push(t);
    }
    const ORDER = ['Inflation', 'Oil', 'US pump prices', 'Stocks', 'Currencies'];
    groups.sort((x, y) => ORDER.indexOf(x.name) - ORDER.indexOf(y.name));
    strip.replaceChildren(...groups.map(g => el('div', { class: 'tile-group', role: 'group', 'aria-label': g.name },
      el('span', { class: 'group-label' }, g.name), el('div', { class: 'tiles' }, ...g.tiles.map(tile)))));
    strip.hidden = false;
  }

  let searchTimer;
  $('search').addEventListener('input', e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.query = e.target.value; renderColumns(); }, 200);
  });

  // Phones: scrolling down a column hides the header and markets strip for more reading room;
  // scrolling up, or reaching the top, brings them back. The column tabs stay visible.
  const phone = window.matchMedia && matchMedia('(max-width: 720px)');
  let lastY = 0;
  document.addEventListener('scroll', e => {
    const el = e.target;
    if (!phone || !phone.matches || !el.classList || !el.classList.contains('col-body')) return;
    const y = el.scrollTop;
    const dy = y - lastY;
    if (Math.abs(dy) < 12) return;
    lastY = y;
    const typing = document.activeElement === $('search');
    document.body.classList.toggle('compact', dy > 0 && y > 40 && !typing);
  }, true);
  // Switching columns starts a new scroll position, so remember the one in view.
  $('columns').addEventListener('scroll', () => { lastY = 0; document.body.classList.remove('compact'); }, { passive: true });
  if (phone) phone.addEventListener('change', () => document.body.classList.remove('compact'));

  renderRegions(); renderUpdated(); renderHoroscope(); renderMarkets(); renderColumns(); renderProblems();
  setInterval(renderUpdated, 60000);
  // Pick up new data/news.js every 15 minutes, unless the reader is busy with the brief box or a search.
  setInterval(() => {
    if ($('briefBox').hidden && $('horoBox').hidden && !$('search').value.trim()) location.reload();
  }, 15 * 60000);
})();
