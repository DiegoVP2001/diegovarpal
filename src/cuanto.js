// "Cuánto es un millón de dólares": search, filters, comparison. Data comes embedded in the page.
(async () => {
  // if this fails, the list already written in the page stays
  const data = await (await fetch(document.querySelector('script[data-data]').dataset.data)).json();
  const $ = id => document.getElementById(id);
  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'class') node.className = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value);
    }
    node.append(...children.filter(c => c !== null && c !== ''));
    return node;
  };
  const { nf, money, times, unitMoney, plain, slug } = Graficos;
  const plurals = { cama: 'camas', alumno: 'alumnos', 'niño': 'niños', vivienda: 'viviendas', plaza: 'plazas', metro: 'metros' };
  const sizeText = w => w.size ? nf(w.size, Number.isInteger(w.size) ? 0 : Number.isInteger(w.size * 10) ? 1 : 2) + ' ' + (w.size === 1 ? w.unit : plurals[w.unit] || w.unit) : 'tamaño no informado';
  const perUnit = w => {
    if (!w.size) return 'no se puede calcular';
    return unitMoney(w.usd / w.size) + ' por ' + w.unit;
  };
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  const clean = t => (t || '').replace(/\s+/g, ' ').trim();
  const works = data.works.map((w, id) => ({
    raw: w, id, name: w.name, cat: w.category, kind: w.kind_of_work, size: w.size, unit: w.unit, usd: w.usd_millions,
    tipo: w.amount_kind, state: w.state || '', quote: clean(w.quote), notes: w.notes, sources: w.sources,
    stateKey: w.state ? w.state.split(' (')[0] : 'sin información',
  })).sort((a, b) => a.usd - b.usd);
  const byId = new Map(works.map(w => [w.id, w]));

  const PAGE = 24;
  const state = { amount: 100, min: null, max: null, q: '', cat: new Set(), tipo: new Set(), stateKey: new Set(), open: new Set(), picked: [], shown: PAGE, desc: false };

  // ---- filters
  const tipoHints = { 'costo final': 'Lo que costó la obra terminada', adjudicado: 'Lo que dice el contrato', anunciado: 'Lo que anunció una autoridad', presupuesto: 'Un cálculo antes de licitar o construir' };
  const groups = [
    { key: 'cat', box: 'optCat', values: Object.keys(data.categories).filter(id => data.categories[id].cases), label: id => data.categories[id].title },
    { key: 'tipo', box: 'optTipo', values: ['costo final', 'adjudicado', 'anunciado', 'presupuesto'], label: cap, hint: v => tipoHints[v] },
    { key: 'stateKey', box: 'optState', values: ['terminada', 'en obra', 'por construir', 'proyecto', 'sin información'], label: cap },
  ];
  for (const g of groups) {
    for (const value of g.values) {
      const button = el('button', { type: 'button', class: 'opt', 'aria-pressed': 'false' },
        el('span', { class: 'box', 'aria-hidden': 'true' }),
        el('span', { class: 'text' }, g.label(value), g.hint ? el('small', {}, g.hint(value)) : null),
        el('span', { class: 'n' }, String(works.filter(w => w[g.key] === value).length)));
      button.addEventListener('click', () => {
        const set = state[g.key];
        set.has(value) ? set.delete(value) : set.add(value);
        button.setAttribute('aria-pressed', String(set.has(value)));
        state.shown = PAGE;
        render();
      });
      $(g.box).append(button);
    }
  }

  // ---- amount
  const budgets = data.budgets.map(b => ({ v: b.usd_millions, text: nf(b.usd_millions, b.usd_millions >= 100 ? 0 : 1).replace(/,0$/, ''), label: b.label.split(' (')[0] }))
    .sort((a, b) => a.v - b.v);
  // Chilean format (1.234,5); a lone dot before one or two digits is read as a decimal point
  const parse = text => parseFloat(/^\d+\.\d{1,2}$/.test(text.trim()) ? text : text.replace(/\./g, '').replace(',', '.'));
  const setAmount = text => { $('amount').value = text; readAmount(); };
  const readAmount = () => {
    state.amount = Math.max(0, parse($('amount').value) || 0);
    render();
  };
  for (const b of budgets) $('budget').append(el('option', { value: b.text }, b.label + ' (US$' + b.text + ' M)'));
  $('budget').addEventListener('change', e => e.target.value && setAmount(e.target.value));
  $('amount').addEventListener('input', readAmount);
  $('amount').addEventListener('focus', e => e.target.select()); // typing replaces the number
  // cost of the work, in millions; an empty box means no limit
  for (const key of ['min', 'max']) {
    $(key).addEventListener('input', e => {
      const value = parse(e.target.value);
      state[key] = Number.isFinite(value) ? value : null;
      state.shown = PAGE;
      render();
    });
  }
  $('search').addEventListener('input', e => { state.q = plain(e.target.value).trim(); state.shown = PAGE; render(); });

  // ---- cards: built once, then shown, hidden and reordered
  const cards = new Map();
  const card = w => {
    if (cards.has(w.id)) return cards.get(w.id);
    const timesNode = el('strong');
    const more = el('div', { class: 'more in', hidden: '' },
      el('p', {}, w.state ? 'Estado: ' + w.state : 'Estado no informado'),
      ...w.notes.map(t => el('p', { class: 'note' }, t)),
      ...w.sources.map(s => el('a', { href: s.url, target: '_blank', rel: 'noopener' }, '[' + s.ref + '] ' + s.title + ' ↗')));
    const open = el('button', { type: 'button', class: 'chip', 'aria-expanded': 'false' }, 'Fuente');
    const pick = el('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' }, 'Comparar');
    const node = el('article', { class: 'card in' },
      el('p', { class: 'kind' }, w.kind), el('h3', {}, w.name), el('p', { class: 'num' }, money(w.usd)),
      el('p', { class: 'times' }, 'Cabe ', timesNode, ' veces'),
      el('p', { class: 'meta' }, cap(sizeText(w)) + '. ' + (w.tipo === 'costo final' ? 'Costo final' : 'Monto ' + w.tipo)),
      el('p', { class: 'quote' }, '"' + w.quote + '"'), more, el('div', { class: 'actions' }, open, pick));
    open.addEventListener('click', () => {
      more.hidden = !more.hidden;
      node.classList.toggle('open', !more.hidden);
      open.setAttribute('aria-expanded', String(!more.hidden));
      open.textContent = more.hidden ? 'Fuente' : 'Cerrar';
    });
    pick.addEventListener('click', () => toggle(w.id));
    const entry = { node, timesNode, pick };
    cards.set(w.id, entry);
    return entry;
  };
  const toggle = id => {
    const at = state.picked.indexOf(id);
    if (at >= 0) state.picked.splice(at, 1);
    else if (state.picked.length < 4) state.picked.push(id);
    render();
  };

  // ---- comparison
  const renderCompare = () => {
    const picked = state.picked.map(id => byId.get(id));
    $('compare').hidden = $('tray').hidden = !picked.length;
    if (!picked.length) return;
    const top = Math.max(...picked.map(w => w.usd));
    $('pickHint').textContent = picked.length === 1 ? 'Marca otra obra para compararlas.' : 'La barra más larga es la obra más cara; las otras se miden contra ella.';
    $('trayText').textContent = picked.length + (picked.length === 1 ? ' obra marcada' : ' obras marcadas') + ' de 4';
    $('cols').replaceChildren(...picked.map(w => el('div', { class: 'col' },
      el('h3', {}, w.name), el('p', { class: 'num' }, money(w.usd)),
      el('div', { class: 'meter', 'aria-hidden': 'true', style: 'width:' + Math.max(1, 100 * w.usd / top) + '%' }),
      el('dl', {}, ...[['Tipo de obra', w.kind], ['Tamaño', sizeText(w)], ['Por unidad', perUnit(w)], ['El monto es', w.tipo], ['Estado', w.state || 'no informado'], ['Cuántas caben en tu monto', times(state.amount / w.usd)]]
        .map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
      el('button', { type: 'button', class: 'chip', onclick: () => toggle(w.id) }, 'Quitar'))));
  };

  // ---- render
  const render = () => {
    const list = works.filter(w => groups.every(g => !state[g.key].size || state[g.key].has(w[g.key])) && (!state.q || plain(w.name + ' ' + w.kind).includes(state.q))
      && (state.min === null || w.usd >= state.min) && (state.max === null || w.usd <= state.max));
    if (state.desc) list.reverse();
    $('count').textContent = list.length + (list.length === 1 ? ' obra' : ' obras');
    $('reset').hidden = !(state.q || state.min !== null || state.max !== null || groups.some(g => state[g.key].size));
    $('empty').hidden = !!list.length;

    const full = state.picked.length >= 4;
    const visible = list.slice(0, state.shown).map(w => {
      const c = card(w), on = state.picked.includes(w.id);
      c.node.classList.toggle('hit', state.cat.has(w.cat)); // the chosen types stand out on each card
      c.timesNode.textContent = times(state.amount / w.usd);
      c.pick.setAttribute('aria-pressed', String(on));
      c.pick.textContent = on ? '✓ Comparando' : full ? 'Máximo 4' : 'Comparar';
      c.pick.disabled = full && !on;
      return c.node;
    });
    // only move nodes when the list really changed, so focus and animations are not reset
    const grid = $('grid');
    if (visible.length !== grid.children.length || visible.some((n, i) => grid.children[i] !== n)) grid.replaceChildren(...visible);
    $('more').hidden = list.length <= state.shown;
    $('more').textContent = 'Ver más obras (' + (list.length - state.shown) + ')';

    $('fits').hidden = !state.cat.size;
    $('fitsTitle').textContent = 'Con US$ ' + $('amount').value + ' millones te alcanza para (uso la mediana, o sea, el caso del medio; cada tipo por separado, no se suman)';
    $('fitsList').replaceChildren(...[...state.cat].map(id => {
      const c = data.categories[id], ref = c.reference_usd_millions;
      return el('li', {}, el('span', { class: 'num' }, ref ? times(state.amount / ref) : 'sin dato'), ' ' + c.title);
    }));

    for (const g of groups) {
      const badge = $(g.box).closest('details').querySelector('.picked');
      badge.hidden = !state[g.key].size;
      badge.textContent = state[g.key].size;
    }
    $('budget').value = budgets.some(b => b.text === $('amount').value) ? $('amount').value : '';
    for (const b of $('sorts').children) b.setAttribute('aria-pressed', String((b.dataset.desc === '1') === state.desc));
    renderCompare();
    renderView(list);
  };

  // ---- charts: the filters and the amount are the same as in the list
  const byslug = new Map(data.works.map(w => [slug(w), w]));
  const presets = JSON.parse(document.querySelector('script[data-presets]').dataset.presets);
  const types = { obras: 'Comparar obras', cuadros: 'Una obra como medida', caben: 'Cuántas caben', puntos: 'Todas por tipo', unidad: 'Costo por unidad' };
  const typeHints = {
    obras: 'Agrega o quita obras. Si haces clic en una barra, queda destacada.',
    cuadros: 'Elige una obra y mira cuántas caben en el monto de arriba.',
    caben: 'Cambia el monto de arriba. Con el filtro "Tipo de obra" eliges qué filas mostrar.',
    puntos: 'Los filtros deciden qué obras aparecen.',
    unidad: 'Solo entran las obras que informan su tamaño.',
  };
  const START = { g: 'obras', o: [], e: '', c: 'liceo', b: 'tipo', ms: [], a: false, d: '', t: '' };
  const chart = { ...START, ...presets[0] };
  const MAX = 15;
  let view = 'lista', drawn = null, filtered = [];
  const unitCats = Object.keys(data.categories).filter(id => data.works.filter(w => w.category === id && w.size).length > 1);
  $('unitCat').append(...unitCats.map(id => el('option', { value: id }, data.categories[id].title)));
  // the type goes in the name because some works share theirs (El Alto, Arica is a park and a kindergarten)
  const longName = w => w.name + ' · ' + w.kind_of_work;
  $('workNames').append(...data.works.map(w => el('option', { value: longName(w) })));

  const autoTitle = () => ({
    obras: 'Obras de Chile, en millones de dólares',
    cuadros: chart.o.length ? 'US$' + $('amount').value + ' millones, medidos en ' + byslug.get(chart.o[0]).name : '',
    caben: '¿Para cuánto alcanzan ' + $('amount').value + ' millones de dólares?',
    puntos: 'Obras de Chile, por tipo',
    unidad: data.categories[chart.c].title + ': costo por ' + data.categories[chart.c].unit,
  })[chart.g];
  const axis = { obras: 'Millones de dólares', puntos: 'Millones de dólares', caben: 'Cuántas caben', unidad: ' de dólares por ' };
  const options = () => ({
    works: chart.o.map(id => byslug.get(id)), amount: state.amount, amounts: [...new Set([state.amount, ...chart.ms])].filter(v => v > 0), names: presets.find(p => p.t === chart.t)?.n,
    base: chart.b, cats: [...state.cat], cat: chart.c, filtered: filtered.map(w => w.raw), desc: state.desc, log: chart.e === 'log',
  });
  const picture = (width, theme, pad, style) => {
    const o = options(), rows = o.amount > 0 || !['caben', 'cuadros'].includes(chart.g) ? Graficos.build(chart.g, data, o) : [];
    const small = chart.g === 'unidad' && rows.every(r => r.value < 1);
    return { rows, ...Graficos.draw(chart.g, rows, { width, theme, pad, style, title: chart.t || autoTitle(), log: o.log, thousands: small, mark: chart.d, amount: chart.a ? o.amount : null,
      axis: chart.g === 'unidad' ? (small ? 'Miles' : 'Millones') + axis.unidad + data.categories[chart.c].unit : axis[chart.g], notes: rows.length ? Graficos.footnotes(chart.g, data, o, rows) : ['Con esas opciones no hay nada que dibujar.'] }) };
  };
  const drawChart = () => {
    if (view !== 'graficos') return;
    const width = Math.floor($('plot').clientWidth);
    if (!width) return;
    const at = $('plot').contains(document.activeElement) ? document.activeElement.dataset.i : null;
    drawn = picture(width, 'oscuro', 0);
    $('plot').innerHTML = drawn.svg; // draw() escapes every text
    if (at) $('plot').querySelector('[data-i="' + at + '"]')?.focus();
    const flat = drawn.rows.flatMap(r => r.points || [r]);
    const cells = flat.map(r => chart.g === 'cuadros' ? [r.label, r.work.name, r.text, ''] : [r.label, r.sub, r.text, r.work ? (r.work.amount_kind === 'costo final' ? 'costo final' : 'monto ' + r.work.amount_kind) + (Graficos.caveat(r.work) ? '; ' + Graficos.caveat(r.work) : '') : '']);
    const head = chart.g === 'cuadros' ? ['Monto', 'Obra', 'Cuántas caben', ''] : [chart.g === 'caben' && chart.b === 'tipo' ? 'Tipo' : 'Obra', 'Detalle', chart.g === 'caben' ? 'Cuántas caben' : 'Monto', 'Qué es el monto'];
    $('chartTable').replaceChildren(el('thead', {}, el('tr', {}, ...head.map(t => el('th', { scope: 'col' }, t)))), el('tbody', {}, ...cells.map(r => el('tr', {}, ...r.map(t => el('td', {}, t))))));
  };
  const renderView = list => {
    if (list) filtered = list;
    const on = view === 'graficos';
    for (const b of $('views').children) b.setAttribute('aria-pressed', String(b.dataset.view === view));
    $('charts').hidden = !on;
    $('grid').hidden = on;
    if (!on) return;
    for (const id of ['more', 'fits', 'compare', 'tray', 'empty']) $(id).hidden = true;
    for (const b of $('types').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.g === chart.g));
    for (const b of $('presets').querySelectorAll('button')) b.setAttribute('aria-pressed', String(presets[b.dataset.n].t === chart.t));
    for (const node of $('options').querySelectorAll('[data-for]')) node.hidden = !node.dataset.for.split(' ').includes(chart.g) || node.contains($('addWork')) && chart.g === 'caben' && chart.b === 'tipo';
    const usesWorks = chart.g === 'obras' || chart.g === 'caben' && chart.b === 'obras';
    $('useFiltered').textContent = 'Traer las ' + filtered.length + ' de los filtros';
    $('useFiltered').hidden ||= !filtered.length || filtered.length > MAX || filtered.length === works.length;
    $('chosen').hidden = !usesWorks;
    $('chosen').replaceChildren(...chart.o.map(id => el('li', {}, el('button', { type: 'button', class: 'chip', 'aria-label': 'Quitar ' + byslug.get(id).name, onclick: () => { chart.o = chart.o.filter(x => x !== id); edited(); } }, byslug.get(id).name + ' ×'))));
    $('addWork').disabled = usesWorks && chart.o.length >= MAX;
    $('chartHint').textContent = usesWorks && chart.o.length >= MAX ? 'Llegaste al máximo de ' + MAX + ' obras. Quita alguna para agregar otra.' : typeHints[chart.g];
    $('unitCat').value = chart.c; $('base').value = chart.b; $('scale').value = chart.e; $('showAmount').checked = chart.a;
    if (document.activeElement !== $('amount2')) $('amount2').value = chart.ms.map(amountText).join('; ');
    if (document.activeElement !== $('chartTitle')) $('chartTitle').value = chart.t || autoTitle();
    drawChart();
  };
  // a preset's title stops being true once the chart changes
  const edited = () => { if (presets.some(p => p.t === chart.t)) chart.t = ''; renderView(); };

  // ---- a chart as a link: only what differs from the start
  const filterKeys = { cat: 'fc', tipo: 'ft', stateKey: 'fe' };
  const link = () => {
    const q = new URLSearchParams({ g: chart.g, m: String(state.amount) });
    if (chart.g === 'obras' || chart.g === 'cuadros' || chart.b === 'obras') q.set('o', chart.o.join(','));
    for (const key of ['e', 'd', 't']) if (chart[key]) q.set(key, chart[key]);
    if (chart.g === 'unidad') q.set('c', chart.c);
    if (chart.b === 'obras') q.set('b', 'obras');
    if (chart.ms.length && chart.g === 'cuadros') q.set('ms', chart.ms.join(','));
    if (chart.a) q.set('a', '1');
    if (state.desc) q.set('desc', '1');
    if (state.q) q.set('q', state.q);
    for (const key of ['min', 'max']) if (state[key] !== null) q.set(key, String(state[key]));
    for (const [key, name] of Object.entries(filterKeys)) if (state[key].size) q.set(name, [...state[key]].join(','));
    return location.origin + location.pathname + '?' + q;
  };
  const amountText = v => nf(v, Number.isInteger(v) ? 0 : 1);
  const setFilters = get => {
    for (const g of groups) {
      const wanted = get(filterKeys[g.key]);
      state[g.key].clear();
      [...$(g.box).children].forEach((b, i) => { const on = wanted.includes(g.values[i]); if (on) state[g.key].add(g.values[i]); b.setAttribute('aria-pressed', String(on)); });
    }
  };
  const openLink = () => {
    const q = new URLSearchParams(location.search);
    if (!Object.hasOwn(types, q.get('g') || '')) return;
    const num = key => { const v = parseFloat(q.get(key)); return Number.isFinite(v) && v >= 0 ? v : null; };
    Object.assign(chart, START, {
      g: q.get('g'), o: [...new Set((q.get('o') || '').split(','))].filter(id => byslug.has(id)).slice(0, MAX), e: q.get('e') === 'log' ? 'log' : '', d: q.get('d') || '',
      t: (q.get('t') || '').slice(0, 120), c: unitCats.includes(q.get('c')) ? q.get('c') : START.c, b: q.get('b') === 'obras' ? 'obras' : 'tipo', ms: (q.get('ms') || '').split(',').map(Number).filter(v => v > 0).slice(0, 6), a: q.get('a') === '1',
    });
    setFilters(name => (q.get(name) || '').split(','));
    state.desc = q.get('desc') === '1';
    state.q = plain(q.get('q') || ''); $('search').value = q.get('q') || '';
    for (const key of ['min', 'max']) { state[key] = num(key); $(key).value = state[key] === null ? '' : amountText(state[key]); }
    if (num('m') !== null) { state.amount = num('m'); $('amount').value = amountText(state.amount); }
    view = 'graficos';
  };

  for (const b of $('views').children) b.addEventListener('click', () => { view = b.dataset.view; render(); });
  $('views').hidden = false;
  $('types').append(...Object.entries(types).map(([g, label]) => el('button', { type: 'button', class: 'chip', 'data-g': g, onclick: () => { chart.g = g; chart.d = ''; edited(); } }, label)));
  $('presets').append(...presets.map((p, n) => el('button', { type: 'button', class: 'chip', 'data-n': n, onclick: () => {
    Object.assign(chart, START, p, { o: p.o || chart.o });
    if (p.m) { state.amount = p.m; $('amount').value = amountText(p.m); }
    state.desc = false; state.q = ''; $('search').value = '';
    state.min = state.max = null; $('min').value = $('max').value = '';
    setFilters(() => []);
    render();
  } }, p.label)));
  $('addWork').addEventListener('input', e => {
    const w = data.works.find(x => longName(x) === e.target.value);
    if (!w) return;
    e.target.value = '';
    chart.o = chart.g === 'cuadros' ? [slug(w)] : [...new Set([...chart.o, slug(w)])].slice(0, MAX);
    edited();
  });
  $('useFiltered').addEventListener('click', () => { chart.o = filtered.map(w => slug(w.raw)); chart.d = ''; edited(); });
  $('unitCat').addEventListener('change', e => { chart.c = e.target.value; chart.d = ''; edited(); });
  $('base').addEventListener('change', e => { chart.b = e.target.value; chart.d = ''; edited(); });
  $('scale').addEventListener('change', e => { chart.e = e.target.value; renderView(); });
  $('showAmount').addEventListener('change', e => { chart.a = e.target.checked; renderView(); });
  $('amount2').addEventListener('input', e => { chart.ms = e.target.value.split(';').map(parse).filter(v => v > 0).slice(0, 6); edited(); });
  $('amount').addEventListener('input', () => view === 'graficos' && edited());
  $('budget').addEventListener('change', () => view === 'graficos' && edited());
  $('chartTitle').addEventListener('input', e => { chart.t = e.target.value; drawChart(); });

  // tooltip: same text for pointer and keyboard; a click highlights one row
  const rowAt = target => {
    const node = target.closest?.('[data-i]');
    if (!node) return null;
    const [i, k] = node.dataset.i.split('-').map(Number), row = drawn.rows[i];
    return row && { node, row: k === undefined ? row : row.points[k] };
  };
  const showTip = e => {
    const hit = rowAt(e.target);
    $('tip').hidden = !hit;
    if (!hit) return;
    const { row, node } = hit, w = row.work;
    const box = $('plot').getBoundingClientRect(), mark = (node.querySelector('.m') || node).getBoundingClientRect();
    $('tip').replaceChildren(el('strong', {}, chart.g === 'cuadros' ? row.text + (row.value === 1 ? ' obra' : ' obras') + ' en ' + row.label : row.text), el('span', {}, chart.g === 'cuadros' ? row.work.name : row.label),
      ...(w ? [w.kind_of_work + ', ' + sizeText({ size: w.size, unit: w.unit }), (w.amount_kind === 'costo final' ? 'Costo final' : 'Monto ' + w.amount_kind) + (w.state ? '. Estado: ' + w.state : ''), Graficos.caveat(w) && '* ' + cap(Graficos.caveat(w))].filter(Boolean).map(t => el('span', {}, t)) : [el('span', {}, row.sub)]));
    const x = (e.type === 'focusin' ? mark.right : e.clientX) - box.left, y = mark.top - box.top;
    $('tip').style.left = Math.max(0, Math.min(x + 12, box.width - $('tip').offsetWidth)) + 'px';
    $('tip').style.top = Math.max(0, y - $('tip').offsetHeight - 8) + 'px';
  };
  $('plot').addEventListener('pointermove', showTip);
  $('plot').addEventListener('focusin', showTip);
  for (const type of ['pointerleave', 'focusout']) $('plot').addEventListener(type, () => { $('tip').hidden = true; });
  const highlight = e => {
    const hit = chart.g !== 'cuadros' && rowAt(e.target);
    if (hit) { chart.d = chart.d === hit.row.id ? '' : hit.row.id; drawChart(); }
  };
  $('plot').addEventListener('click', highlight);
  $('plot').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); highlight(e); } });
  new ResizeObserver(() => { if (view === 'graficos' && drawn && Math.floor($('plot').clientWidth) !== Number($('plot').firstChild?.getAttribute('width'))) drawChart(); }).observe($('plot'));
  document.fonts?.ready.then(drawChart); // widths change when the fonts arrive

  // the image is drawn again at a fixed size, with its fonts inside, so it looks the same from any screen
  const asDataUrl = async url => {
    const blob = await (await fetch(url)).blob();
    return new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = fail; r.readAsDataURL(blob); });
  };
  const fontStyle = async () => {
    const faces = [...document.styleSheets].flatMap(s => [...s.cssRules]).filter(r => r instanceof CSSFontFaceRule && !/italic/.test(r.style.fontStyle));
    return (await Promise.all(faces.map(async r => {
      const src = r.style.getPropertyValue('src').match(/url\("?([^")]+)"?\)/)?.[1];
      return src ? r.cssText.replace(/url\("?[^")]+"?\)/, 'url(' + await asDataUrl(new URL(src, r.parentStyleSheet.href)) + ')') : '';
    }))).join('');
  };
  const chartImage = async (theme, scale = 2) => {
    await document.fonts.ready;
    const { svg, height } = picture(900, theme, 32, await fontStyle());
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const canvas = el('canvas', { width: 900 * scale, height: height * scale });
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return new Promise(done => canvas.toBlob(done, 'image/png'));
  };
  const say = text => { $('taken').textContent = text; setTimeout(() => { $('taken').textContent = ''; }, 5000); };
  $('savePng').addEventListener('click', async () => {
    try {
      const url = URL.createObjectURL(await chartImage($('theme').value));
      const name = plain(chart.t || autoTitle()).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      el('a', { href: url, download: name + '.png' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      say('Imagen lista.');
    } catch { say('No pude crear la imagen en este navegador.'); }
  });
  $('copyLink').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link()); say('Enlace copiado.'); } catch { history.replaceState(null, '', link()); say('El enlace quedó en la barra de direcciones.'); }
  });
  openLink();

  $('reset').addEventListener('click', () => {
    state.q = ''; $('search').value = ''; state.shown = PAGE;
    state.min = state.max = null; $('min').value = $('max').value = '';
    for (const g of groups) { state[g.key].clear(); for (const b of $(g.box).children) b.setAttribute('aria-pressed', 'false'); }
    render();
  });
  $('more').addEventListener('click', () => { state.shown += PAGE; render(); });
  $('clearPicked').addEventListener('click', () => { state.picked = []; render(); });
  for (const b of $('sorts').children) b.addEventListener('click', () => { state.desc = b.dataset.desc === '1'; render(); });
  $('toggleSide').addEventListener('click', () => {
    const shown = $('side').classList.toggle('show');
    $('toggleSide').setAttribute('aria-expanded', String(shown));
    $('toggleSide').textContent = shown ? 'Ocultar filtros' : 'Filtros';
  });
  render();
})();
