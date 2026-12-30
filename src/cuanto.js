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
    raw: w, slug: slug(w), id, name: w.name, cat: w.category, kind: w.kind_of_work, size: w.size, unit: w.unit, usd: w.usd_millions,
    tipo: w.amount_kind, state: w.state || '', quote: clean(w.quote), notes: w.notes, sources: w.sources,
    stateKey: w.state ? w.state.split(' (')[0] : 'sin información',
  })).sort((a, b) => a.usd - b.usd);
  const bySlug = new Map(works.map(w => [w.slug, w]));

  const PAGE = 24;
  const state = { amount: 100, min: null, max: null, q: '', cat: new Set(), tipo: new Set(), stateKey: new Set(), open: new Set(), shown: PAGE, desc: false };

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
    pick.addEventListener('click', () => choose(w.slug));
    // the figure and the name can be dragged to the panel; the rest of the card stays selectable
    for (const grip of [node.querySelector('h3'), node.querySelector('.num')]) {
      grip.draggable = true;
      grip.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-obra', w.slug); e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setDragImage(node, 20, 20); document.body.classList.add('dragging'); });
      grip.addEventListener('dragend', () => document.body.classList.remove('dragging'));
    }
    const entry = { node, timesNode, pick };
    cards.set(w.id, entry);
    return entry;
  };
  // ---- render
  const render = () => {
    const list = works.filter(w => groups.every(g => !state[g.key].size || state[g.key].has(w[g.key])) && (!state.q || plain(w.name + ' ' + w.kind).includes(state.q))
      && (state.min === null || w.usd >= state.min) && (state.max === null || w.usd <= state.max));
    if (state.desc) list.reverse();
    $('count').textContent = list.length + (list.length === 1 ? ' obra' : ' obras');
    $('reset').hidden = !(state.q || state.min !== null || state.max !== null || groups.some(g => state[g.key].size));
    $('empty').hidden = !!list.length;

    const full = chart.o.length >= MAX;
    const visible = list.slice(0, state.shown).map(w => {
      const c = card(w), on = chart.o.includes(w.slug);
      c.node.classList.toggle('hit', state.cat.has(w.cat)); // the chosen types stand out on each card
      c.timesNode.textContent = times(state.amount / w.usd);
      c.pick.setAttribute('aria-pressed', String(on));
      c.pick.textContent = on ? '✓ En gráfica' : full ? 'Máximo ' + MAX : 'A la gráfica';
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
    renderPanel();
  };

  // ---- charts: a panel beside the list. The cards choose the works and the amount is the one at the top
  const article = JSON.parse(document.querySelector('script[data-article]').dataset.article);
  const MAX = 12;
  // both charts use the same works, in the order the reader gives them; the measure is one of them
  const chart = { open: false, tab: 'comparar', o: [], unit: null, examples: false };
  const unitSlug = () => chart.o.includes(chart.unit) ? chart.unit : chart.o[0];
  const amountText = v => nf(v, Number.isInteger(v) ? 0 : 1);
  const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const isArticle = () => same(chart.o, article[chart.tab].obras) && (chart.tab === 'comparar' || unitSlug() === article.medir.medida && state.amount === article.medir.monto && chart.examples);
  const autoTitle = () => {
    if (isArticle()) return article[chart.tab].titulo;
    if (chart.tab === 'comparar') return 'Obras de Chile, en millones de dólares';
    const w = bySlug.get(unitSlug());
    return '¿Cuántas veces cabe ' + w.kind + ' ' + w.name + '?';
  };
  const picture = (width, theme, pad, style) => {
    const examples = chart.examples ? article.medir.montos : [];
    const amounts = [...examples, ...(state.amount > 0 && !examples.some(e => e.monto === state.amount) ? [{ monto: state.amount, nombre: 'Tu monto' }] : [])];
    const rows = Graficos.build(chart.tab, { works: chart.o.map(id => bySlug.get(id).raw), unit: bySlug.get(unitSlug()).raw, amounts });
    const notes = rows.length ? Graficos.footnotes(chart.tab, data, rows) : ['Escribe un monto o suma otra obra para medirla con esta.'];
    return { rows, ...Graficos.draw(chart.tab, rows, { width, theme, pad, style, title: autoTitle(), notes }) };
  };
  let drawn = null;
  const LEFT = 26, RIGHT = 34; // room for the handle that moves a row and the button that takes it out
  const drawChart = () => {
    const width = Math.floor($('plot').clientWidth), comparing = chart.tab === 'comparar';
    if (!width || !chart.o.length) return;
    drawn = picture(width - LEFT - RIGHT, 'oscuro', 0);
    $('plot').innerHTML = drawn.svg; // draw() escapes every text
    drawn.rows.forEach((r, i) => {
      const w = comparing ? r.work : r.own, name = w ? w.name : r.label, top = 'top:' + drawn.tops[i] + 'px';
      if (w && chart.o.length > 1) {
        const grip = el('button', { type: 'button', class: 'grip', style: top, 'data-id': r.id, 'aria-label': 'Mover ' + name + ' con las flechas arriba y abajo', title: 'Arrastra para ordenar' }, '⠿');
        grip.addEventListener('keydown', e => {
          const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
          if (!step) return;
          e.preventDefault();
          moveTo(r.id, movable()[movable().indexOf(r.id) + step]);
          $('plot').querySelector('.grip[data-id="' + r.id + '"]').focus();
        });
        $('plot').append(grip);
      }
      if (w || chart.examples) $('plot').append(el('button', { type: 'button', class: 'out', style: top, 'aria-label': 'Quitar ' + name, onclick: () => { if (w) choose(r.id); else { chart.examples = false; render(); } $('plot').querySelector('.out')?.focus(); } }, '✕'));
    });
    if (dragged) $('plot').querySelector('.grip[data-id="' + dragged + '"]')?.classList.add('on');
    const works = comparing ? chart.o.map(id => bySlug.get(id)) : [];
    const table = comparing ? [['Obra', 'Monto', 'Tamaño', 'Por unidad', 'El monto es', 'Estado'], ...works.map(w => [w.kind + ' ' + w.name, money(w.usd), sizeText(w), perUnit(w), w.tipo + (Graficos.caveat(w.raw) ? '; ' + Graficos.caveat(w.raw) : ''), w.state || 'no informado'])]
      : [['Monto', 'Cuántas caben'], ...drawn.rows.map(r => [r.label, r.text])];
    const line = (cells, tag) => el('tr', {}, ...cells.map(t => el(tag, {}, t)));
    $('chartTable').replaceChildren(el('thead', {}, line(table[0], 'th')), el('tbody', {}, ...table.slice(1).map(cells => line(cells, 'td'))));
  };
  const foldText = (button, text, arrow, first) => button.replaceChildren(...[el('span', { 'aria-hidden': 'true' }, arrow), ' ' + text + ' '][first ? 'slice' : 'reverse']());
  const renderPanel = () => {
    const comparing = chart.tab === 'comparar', some = chart.o.length > 0;
    $('panel').classList.toggle('folded', !chart.open);
    $('panelBody').inert = !chart.open;
    $('foldPanel').setAttribute('aria-expanded', String(chart.open));
    foldText($('foldPanel'), chart.open ? 'Ocultar gráficas' : 'Ver gráficas', chart.open ? '›' : '‹', !chart.open);
    document.body.classList.toggle('with-panel', chart.open);
    $('tray').hidden = chart.open || !some;
    $('trayText').textContent = chart.o.length + (chart.o.length === 1 ? ' obra' : ' obras') + ' en la gráfica';
    for (const b of $('panel').querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed', String(b.dataset.tab === chart.tab));
    $('blank').hidden = some;
    $('made').hidden = !some;
    $('blankWhat').textContent = comparing ? 'Aquí ves cuánto cuesta una obra al lado de otra.' : 'Aquí eliges una obra como medida y ves cuántas veces cabe en tu monto y en las demás.';
    if (!some) return;
    $('measure').hidden = comparing;
    $('unit').replaceChildren(...chart.o.map(id => el('option', { value: id }, bySlug.get(id).kind + ' ' + bySlug.get(id).name)));
    $('unit').value = unitSlug();
    if (document.activeElement !== $('amount2')) $('amount2').value = $('amount').value;
    $('chartHint').textContent = (movable().length > 1 ? 'Arrastra una fila para cambiar el orden. ' : '') + (comparing ? '' : 'Para sumar otra obra, toca "A la gráfica" en la lista.');
    drawChart();
  };
  // order: the rows that are works can move; in the second chart the measure is not a row
  const movable = () => chart.tab === 'comparar' ? chart.o : chart.o.filter(id => id !== unitSlug());
  const moveTo = (id, target) => {
    if (!target || target === id) return;
    const unit = unitSlug(), from = chart.o.indexOf(id), to = chart.o.indexOf(target);
    chart.unit = unit; // the measure stays even if it was only the first one
    chart.o.splice(to, 0, chart.o.splice(from, 1)[0]);
    renderPanel();
  };
  const choose = id => {
    if (chart.o.includes(id)) chart.o = chart.o.filter(x => x !== id);
    else if (chart.o.length < MAX) { chart.o.push(id); if (wide.matches) chart.open = true; }
    render();
  };
  const wide = matchMedia('(min-width: 1100px)'); // below this the panel covers the list
  const openPanel = open => {
    chart.open = open;
    renderPanel();
    if (!wide.matches) (open ? $('foldPanel') : $('togglePanel')).focus();
  };

  // drag a row: with the mouse from anywhere on it, with a finger from its handle, so the page still scrolls
  let dragged = null;
  const rowUnder = y => drawn.rows.findIndex((r, i) => y >= drawn.tops[i] && y < (drawn.tops[i + 1] ?? Infinity));
  $('plot').addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('.out') || e.pointerType === 'touch' && !e.target.closest('.grip')) return;
    const row = drawn.rows[rowUnder(e.clientY - $('plot').getBoundingClientRect().top)];
    if (!row || !movable().includes(row.id) || movable().length < 2) return;
    e.preventDefault();
    dragged = row.id;
    $('tip').hidden = true;
    $('plot').setPointerCapture(e.pointerId);
    $('plot').classList.add('moving');
    drawChart();
  });
  $('plot').addEventListener('pointermove', e => {
    if (!dragged) return;
    const y = e.clientY - $('plot').getBoundingClientRect().top, at = drawn.rows.findIndex(r => r.id === dragged), to = rowUnder(y);
    if (to < 0 || to === at || !movable().includes(drawn.rows[to].id)) return;
    // past the middle of the other row, so rows of different height do not flicker
    const middle = (drawn.tops[to] + (drawn.tops[to + 1] ?? drawn.tops[to] + 60)) / 2;
    if (to > at ? y > middle : y < middle) moveTo(dragged, drawn.rows[to].id);
  });
  for (const type of ['pointerup', 'pointercancel']) $('plot').addEventListener(type, () => { if (dragged) { dragged = null; $('plot').classList.remove('moving'); drawChart(); } });

  // drop a card of the list on the panel, open or folded
  const isWork = e => e.dataTransfer.types.includes('text/x-obra');
  $('panel').addEventListener('dragover', e => { if (isWork(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  $('panel').addEventListener('drop', e => {
    const id = isWork(e) && e.dataTransfer.getData('text/x-obra');
    if (!bySlug.has(id)) return;
    e.preventDefault();
    if (!chart.o.includes(id)) choose(id);
  });

  // ---- a chart as a link
  const link = () => {
    const q = new URLSearchParams({ g: chart.tab, o: chart.o.join(','), ...(chart.tab === 'medir' ? { u: unitSlug(), m: String(state.amount), ...(chart.examples ? { ej: '1' } : {}) } : {}) });
    return location.origin + location.pathname + '?' + q;
  };
  const openLink = () => {
    const q = new URLSearchParams(location.search), ids = [...new Set((q.get('o') || '').split(','))].filter(id => bySlug.has(id));
    const amount = parseFloat(q.get('m'));
    if (!['comparar', 'medir'].includes(q.get('g'))) return false;
    chart.tab = q.get('g');
    chart.o = ids.slice(0, MAX);
    chart.unit = q.get('u');
    chart.examples = q.get('ej') === '1';
    if (chart.tab === 'medir' && amount >= 0) { state.amount = amount; $('amount').value = amountText(amount); }
    return true;
  };

  for (const b of $('panel').querySelectorAll('[data-tab]')) b.addEventListener('click', () => { chart.tab = b.dataset.tab; renderPanel(); });
  $('foldPanel').addEventListener('click', () => openPanel(!chart.open));
  for (const id of ['togglePanel', 'openPanel']) $(id).addEventListener('click', () => openPanel(true));
  $('panel').addEventListener('keydown', e => e.key === 'Escape' && !wide.matches && openPanel(false));
  $('unit').addEventListener('change', e => { chart.unit = e.target.value; renderPanel(); });
  $('amount2').addEventListener('input', e => setAmount(e.target.value));
  $('clearChart').addEventListener('click', () => { chart.o = []; chart.examples = false; render(); });
  $('fromArticle').addEventListener('click', () => {
    chart.o = [...article[chart.tab].obras];
    if (chart.tab === 'medir') { chart.unit = article.medir.medida; chart.examples = true; state.amount = article.medir.monto; $('amount').value = amountText(state.amount); }
    render();
  });
  const foldSide = folded => {
    $('side').classList.toggle('folded', folded);
    $('sideBody').inert = folded;
    $('foldSide').setAttribute('aria-expanded', String(!folded));
    foldText($('foldSide'), folded ? 'Ver filtros' : 'Ocultar filtros', folded ? '›' : '‹', true);
  };
  $('foldSide').addEventListener('click', () => foldSide(!$('side').classList.contains('folded')));

  // tooltip: same text for pointer and keyboard
  const showTip = e => {
    const node = !dragged && e.target.closest?.('[data-i]'), row = node && drawn.rows[node.dataset.i];
    $('tip').hidden = !row;
    if (!row) return;
    const w = bySlug.get(slug(row.own || row.work)), box = $('plot').getBoundingClientRect(), mark = (node.querySelector('.m') || node).getBoundingClientRect();
    $('tip').replaceChildren(el('strong', {}, chart.tab === 'medir' ? row.text + (row.text === '1,0' ? ' vez' : ' veces') : row.text),
      ...[chart.tab === 'medir' ? row.label : row.work.name, chart.tab === 'medir' && !row.own ? 'Medido con ' + w.kind + ' ' + w.name : w.kind + ', ' + sizeText(w), (w.tipo === 'costo final' ? 'Costo final' : 'Monto ' + w.tipo) + (w.state ? '. Estado: ' + w.state : ''), Graficos.caveat(w.raw) && '* ' + cap(Graficos.caveat(w.raw))].filter(Boolean).map(t => el('span', {}, t)));
    const x = (e.type === 'focusin' ? mark.right : e.clientX) - box.left, y = mark.top - box.top;
    $('tip').style.left = Math.max(0, Math.min(x + 12, box.width - $('tip').offsetWidth)) + 'px';
    $('tip').style.top = Math.max(0, y - $('tip').offsetHeight - 8) + 'px';
  };
  $('plot').addEventListener('pointermove', showTip);
  $('plot').addEventListener('focusin', showTip);
  for (const type of ['pointerleave', 'focusout']) $('plot').addEventListener(type, () => { $('tip').hidden = true; });
  let lastWidth = 0;
  new ResizeObserver(() => { const w = $('plot').clientWidth; if (w && w !== lastWidth) { lastWidth = w; drawChart(); } }).observe($('plot'));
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
      const url = URL.createObjectURL(await chartImage('claro'));
      const name = plain(autoTitle()).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      el('a', { href: url, download: name + '.png' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      say('Imagen lista.');
    } catch { say('No pude crear la imagen en este navegador.'); }
  });
  $('copyLink').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link()); say('Enlace copiado.'); } catch { history.replaceState(null, '', link()); say('El enlace quedó en la barra de direcciones.'); }
  });
  $('togglePanel').hidden = $('foldSide').hidden = $('panel').hidden = false;
  chart.open = openLink() || wide.matches;
  foldSide(false);

  $('reset').addEventListener('click', () => {
    state.q = ''; $('search').value = ''; state.shown = PAGE;
    state.min = state.max = null; $('min').value = $('max').value = '';
    for (const g of groups) { state[g.key].clear(); for (const b of $(g.box).children) b.setAttribute('aria-pressed', 'false'); }
    render();
  });
  $('more').addEventListener('click', () => { state.shown += PAGE; render(); });
  for (const b of $('sorts').children) b.addEventListener('click', () => { state.desc = b.dataset.desc === '1'; render(); });
  $('toggleSide').addEventListener('click', () => {
    const shown = $('side').classList.toggle('show');
    $('toggleSide').setAttribute('aria-expanded', String(shown));
    $('toggleSide').textContent = shown ? 'Ocultar filtros' : 'Filtros';
  });
  render();
})();
