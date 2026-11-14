(function () {
  const L = window.NewsLib;
  const DATA = window.NEWS;
  const $ = id => document.getElementById(id);

  const store = {
    get(k, d) { try { const v = localStorage.getItem('nc-' + k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('nc-' + k, v); } catch (e) {} },
  };

  const REGIONS = [['all', 'All'], ['brazil', 'Brazil'], ['ukraine', 'Ukraine'], ['europe', 'Europe'], ['japan', 'Japan'], ['us', 'US'], ['world', 'World']];
  const SIGNS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'];
  const savedRegion = store.get('region', 'all');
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
    const text = sel.value ? (h.signs[sel.value] || '') : '';
    $('horoText').textContent = text;
    $('horoText').title = text;
  }

  /* Columns */
  function card(g) {
    const items = g.items;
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
      el('a', { class: 'headline', href: g.link, target: '_blank', rel: 'noopener', lang: items[0] && items[0].lang }, g.title),
      el('div', { class: 'src' }, `${g.outlet} · ${L.ageText(g.published)}`),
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
    $('problems').textContent = bad.length
      ? `${okN} sources ok. Sources with problems: ` + bad.map(s => `${s.name} (${s.error})`).join('; ')
      : `All ${okN} sources ok.`;
  }

  let searchTimer;
  $('search').addEventListener('input', e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.query = e.target.value; renderColumns(); }, 200);
  });

  renderRegions(); renderUpdated(); renderHoroscope(); renderColumns(); renderProblems();
  setInterval(renderUpdated, 60000);
  // Pick up new data/news.js every 15 minutes, unless the reader is busy with the brief box or a search.
  setInterval(() => {
    if ($('briefBox').hidden && !$('search').value.trim()) location.reload();
  }, 15 * 60000);
})();
