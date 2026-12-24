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
  const nf = (v, d) => v.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
  const money = v => 'US$' + nf(v, v >= 100 ? 0 : v >= 1 ? 1 : 3) + ' M';
  const times = v => v < 0.01 ? 'menos de 0,01' : nf(v, v >= 10 ? 0 : v >= 1 ? 1 : 2);
  const plurals = { cama: 'camas', alumno: 'alumnos', 'niño': 'niños', vivienda: 'viviendas', plaza: 'plazas', metro: 'metros' };
  const sizeText = w => w.size ? nf(w.size, Number.isInteger(w.size) ? 0 : Number.isInteger(w.size * 10) ? 1 : 2) + ' ' + (w.size === 1 ? w.unit : plurals[w.unit] || w.unit) : 'tamaño no informado';
  const perUnit = w => {
    if (!w.size) return 'no se puede calcular';
    const v = w.usd / w.size;
    return (v < 1 ? 'US$' + nf(1000 * v, v < 0.01 ? 1 : 0) + ' mil' : money(v)) + ' por ' + w.unit;
  };
  const plain = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  const clean = t => (t || '').replace(/\s+/g, ' ').trim();
  const works = data.works.map((w, id) => ({
    id, name: w.name, cat: w.category, kind: w.kind_of_work, size: w.size, unit: w.unit, usd: w.usd_millions,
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
  };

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
