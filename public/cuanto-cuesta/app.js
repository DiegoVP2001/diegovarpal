// Charts for the cost page. This part has no page code: it turns works into rows (numbers) and rows into an SVG (drawing).
// cuanto.py puts it before cuanto.js in app.js; test/cuanto-graficos.test.js loads it alone.
const Graficos = (() => {
  const nf = (v, d) => v.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' });
  const money = v => 'US$' + nf(v, v >= 100 ? 0 : v >= 1 ? 1 : 3) + ' M';
  const times = v => v < 0.01 ? 'menos de 0,01' : nf(v, v >= 10 ? 0 : v >= 1 ? 1 : 2);
  // cost of one bed, student, km...; below a million it reads better in thousands
  const unitMoney = v => v < 1 ? 'US$' + nf(1000 * v, v < 0.01 ? 1 : 0) + ' mil' : money(v);
  const plain = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const slug = w => plain(w.category + '-' + w.name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); // names repeat between types
  // "con IVA" is the normal case; the rest changes what the amount covers, so it gets an asterisk
  const caveat = w => w.includes && w.includes !== 'con IVA' ? w.includes : '';
  const star = w => w.name + (caveat(w) ? '*' : '');

  // ---- rows: { id, label, sub, value, text, work }
  const usd = v => money(v).replace(/(,0)? M$/, '\u00a0M'); // the unit never goes alone to the next line
  const rows = {
    // the cost of each chosen work
    comparar: o => o.works.map(w => ({ id: slug(w), label: star(w), sub: w.kind_of_work, value: w.usd_millions, text: money(w.usd_millions), work: w })),
    // how many times one work fits in each amount: { monto, nombre }
    medir: o => o.amounts.map(a => ({ id: String(a.monto), label: a.nombre + ', ' + usd(a.monto), value: a.monto / o.unit.usd_millions, text: times(a.monto / o.unit.usd_millions), work: o.unit })),
  };
  const build = (type, o) => rows[type](o).sort((a, b) => a.value - b.value);
  // with a garden and a metro line together, normal bars would hide the garden
  const isLog = list => list.length > 1 && Math.max(...list.map(r => r.value)) / Math.min(...list.map(r => r.value)) > 50;

  // what the reader must know to compare fairly; always drawn with the chart
  const footnotes = (type, data, list) => {
    const out = [], used = [...new Set(list.map(r => r.work))];
    if (!used.length) return out;
    if (type === 'medir') {
      const n = squareSize(list), w = used[0];
      out.push('Cada cuadro ' + (n === 1 ? 'es una obra' : 'son ' + nf(n, 0) + ' obras') + ' como esta: ' + w.kind_of_work + ' ' + star(w) + ' (' + money(w.usd_millions) + (w.size ? ', ' + nf(w.size, Number.isInteger(w.size) ? 0 : 1) + ' ' + plural(w) : '') + ').');
    } else if (isLog(list)) out.push('Ojo con la escala: cada línea vale diez veces la anterior.');
    const groups = new Map();
    for (const w of used.filter(caveat)) groups.set(caveat(w), [...(groups.get(caveat(w)) || []), full(w)]);
    for (const [text, names] of groups) out.push('* ' + text.charAt(0).toUpperCase() + text.slice(1) + ': ' + names.join('; ') + '.');
    const final = used.filter(w => w.amount_kind === 'costo final').length;
    out.push(final === used.length ? (final === 1 ? 'El monto es el costo final.' : 'Los montos son costos finales.') : final ? 'Solo ' + final + ' de ' + used.length + ' montos ' + (final === 1 ? 'es costo final' : 'son costos finales') + '; el resto son anuncios, contratos o presupuestos.' : 'Son montos anunciados, contratos o presupuestos, no costos finales.');
    const [y, m, d] = data.date.split('-');
    out.push('Fuente: diegovarpal.com/cuanto-cuesta. Dólar y UF del ' + d + '-' + m + '-' + y + '.');
    return out;
  };
  const full = w => w.kind_of_work + ' ' + w.name;
  const plurals = { cama: 'camas', alumno: 'alumnos', 'niño': 'niños', vivienda: 'viviendas', plaza: 'plazas', metro: 'metros' };
  const plural = w => w.size === 1 ? w.unit : plurals[w.unit] || w.unit;
  // one square is one work, unless that would take more than 200 squares
  const squareSize = list => { let n = 1; while (Math.max(...list.map(r => r.value)) / n > 200) n *= 10; return n; };

  // ---- drawing
  const themes = {
    oscuro: { bg: '#0e1013', ink: '#f1f2f4', muted: '#aab0ba', line: '#2b3038', mark: '#ff5a1f' },
    claro: { bg: '#ffffff', ink: '#14181f', muted: '#545b66', line: '#dde1e6', mark: '#ff5a1f' },
  };
  const HEAD = "'Bricolage Grotesque', system-ui, sans-serif", BODY = "'Public Sans', system-ui, sans-serif";
  const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  let ruler;
  const measure = (text, size, weight, family) => {
    if (typeof document === 'undefined') return text.length * size * 0.56;
    ruler ||= document.createElement('canvas').getContext('2d');
    ruler.font = weight + ' ' + size + 'px ' + family;
    return ruler.measureText(text).width;
  };
  const wrap = (text, max, size, weight = 400, family = BODY) => {
    const lines = [];
    let line = '';
    for (const word of String(text).split(/[ \n]+/)) {
      const next = line ? line + ' ' + word : word;
      if (line && measure(next, size, weight, family) > max) { lines.push(line); line = word; } else line = next;
    }
    return line ? [...lines, line] : lines;
  };
  const niceStep = top => {
    const raw = top / 4, p = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 2.5, 5, 10].map(n => n * p).find(s => s >= raw * 0.999);
  };
  const scale = (values, x0, x1, log) => {
    const top = Math.max(...values), low = Math.min(...values);
    if (log) {
      const a = Math.floor(Math.log10(low) + 1e-9);
      const b = Math.max(a + 1, Math.ceil(Math.log10(top) - 1e-9));
      return { at: v => x0 + (Math.log10(v) - a) / (b - a) * (x1 - x0), ticks: Array.from({ length: b - a + 1 }, (_, i) => 10 ** (a + i)) };
    }
    const step = niceStep(top), end = Math.ceil(top / step - 1e-9) * step;
    return { at: v => x0 + v / end * (x1 - x0), ticks: Array.from({ length: Math.round(end / step) + 1 }, (_, i) => i * step) };
  };
  const tick = v => nf(v, v === 0 || v >= 10 || Number.isInteger(v) ? 0 : Math.max(1, -Math.floor(Math.log10(v) + 1e-9)));

  // returns { svg, height, tops } (tops: where each row starts); every mark with data-i answers to pointer and keyboard in the page
  const draw = (type, list, o) => {
    const W = o.width, c = themes[o.theme], pad = o.pad || 0, narrow = W - 2 * pad < 560;
    const X0 = pad, X1 = W - pad, out = [];
    const text = (x, y, t, { size = 14, weight = 400, fill = c.ink, anchor = 'start', family = BODY } = {}) =>
      out.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(t)}</text>`);
    let y = pad;
    const titleSize = narrow ? 22 : 26;
    for (const line of wrap(o.title, X1 - X0, titleSize, 700, HEAD)) { y += titleSize * 1.15; text(X0, y, line, { size: titleSize, weight: 700, family: HEAD }); }
    y += 18;
    const tops = [];
    const group = (i, label, inner) => out.push(`<g data-i="${i}" tabindex="0" role="img" aria-label="${esc(label)}">${inner}</g>`);

    if (type === 'medir') {
      const n = squareSize(list), size = narrow ? 18 : 26, gap = 4, per = Math.floor((X1 - X0 + gap) / (size + gap));
      list.forEach((r, i) => {
        y += 36;
        tops.push(y - 26);
        text(X0, y, r.text, { size: 34, weight: 700, family: HEAD });
        const x0 = X0 + measure(r.text, 34, 700, HEAD) + 10, lines = wrap(r.label, X1 - x0, 14);
        lines.forEach((l, k) => text(x0, y - (lines.length - 1 - k) * 17, l, { size: 14, fill: c.muted }));
        y += 14;
        const units = r.value / n, total = Math.max(1, Math.ceil(units - 1e-9));
        let inner = '';
        for (let k = 0; k < total; k++) {
          const x = X0 + (k % per) * (size + gap), yy = y + Math.floor(k / per) * (size + gap), part = Math.min(1, units - k);
          if (part < 1) inner += `<rect x="${x}" y="${yy}" width="${size}" height="${size}" rx="2" fill="${c.line}"/>`;
          inner += `<rect x="${x}" y="${yy}" width="${(size * part).toFixed(1)}" height="${size}" rx="2" fill="${c.mark}"/>`;
        }
        group(i, r.label + ': ' + r.text, inner);
        y += Math.ceil(total / per) * (size + gap) + 12;
      });
    } else if (list.length) {
      const log = isLog(list);
      const labelW = narrow ? 0 : Math.min(290, (X1 - X0) * 0.36);
      const tail = Math.max(...list.map(r => measure(r.text, 15, 700, BODY))) + 14;
      const s = scale(list.map(r => r.value), X0 + labelW + (labelW ? 14 : 0) + (log ? 6 : 0), X1 - tail, log);
      const top = y + 4;
      y = top;
      const marks = [];
      list.forEach((r, i) => {
        const space = narrow ? X1 - X0 : labelW;
        const lines = wrap(r.label, space, 14, 600), sub = wrap(r.sub, space, 12);
        const textH = lines.length * 17 + sub.length * 15, h = narrow ? textH + 36 : Math.max(textH, 26) + 14;
        const mid = narrow ? y + textH + 14 : y + h / 2;
        let ty = narrow ? y : y + (h - textH) / 2;
        const labels = [];
        for (const l of lines) { ty += 17; labels.push([l, ty - 4, 600, c.ink, 14]); }
        for (const l of sub) { ty += 15; labels.push([l, ty - 4, 400, c.muted, 12]); }
        marks.push({ r, i, y, h, mid, labels });
        tops.push(y);
        y += h;
      });
      for (const v of s.ticks) {
        const x = s.at(v);
        out.push(`<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${top}" y2="${y}" stroke="${c.line}"/>`);
        const t = tick(v), half = measure(t, 12, 400, BODY) / 2;
        text(Math.max(X0 + half, Math.min(x, X1 - half)), y + 16, t, { size: 12, fill: c.muted, anchor: 'middle' });
      }
      for (const { r, i, y: yy, h, mid, labels } of marks) {
        const m = mid.toFixed(1), side = labels.map(([l, ly, w, fill, size]) => {
          const at = out.length; text(X0, ly, l, { weight: w, fill, size }); return out.splice(at).join('');
        }).join('');
        const x = s.at(r.value), zero = s.at(s.ticks[0]);
        const width = Math.max(1.5, x - zero), k = Math.min(4, width / 2);
        // a bar needs a zero, and a logarithmic scale has none: there, a dot
        const mark = log ? `<circle class="m" cx="${x.toFixed(1)}" cy="${m}" r="7" fill="${c.mark}"/>`
          : `<path class="m" d="M${zero.toFixed(1)} ${mid - 9}h${(width - k).toFixed(1)}q${k} 0 ${k} ${k}v${18 - 2 * k}q0 ${k} ${-k} ${k}h${-(width - k).toFixed(1)}z" fill="${c.mark}"/>`;
        const at = out.length;
        text(x + (log ? 13 : 8), mid + 5, r.text, { size: 15, weight: 700 });
        group(i, r.label + ': ' + r.text, `<rect x="${X0}" y="${yy}" width="${X1 - X0}" height="${h}" fill="transparent"/>` + side + mark + out.splice(at).join(''));
      }
      y += 34;
      text(X1 - tail, y, 'Millones de dólares', { size: 12, fill: c.muted, anchor: 'end' });
      y += 6;
    }
    y += 4;
    for (const note of o.notes) for (const line of wrap(note, X1 - X0, 12)) { y += 17; text(X0, y, line, { size: 12, fill: c.muted }); }
    y += 8 + pad;
    const height = Math.ceil(y);
    return { height, tops, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" width="${W}" height="${height}" role="group" aria-label="${esc(o.title)}">${o.style ? `<style>${o.style}</style>` : ''}<rect width="${W}" height="${height}" fill="${c.bg}"/>${out.join('')}</svg>` };
  };

  return { nf, money, times, unitMoney, plain, slug, caveat, star, build, footnotes, isLog, draw, squareSize };
})();
if (typeof module !== 'undefined') module.exports = Graficos;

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

    const measuring = chart.tab === 'medir', full = !measuring && chart.o.length >= MAX;
    const visible = list.slice(0, state.shown).map(w => {
      const c = card(w), on = measuring ? chart.unit === w.slug : chart.o.includes(w.slug);
      c.node.classList.toggle('hit', state.cat.has(w.cat)); // the chosen types stand out on each card
      c.timesNode.textContent = times(state.amount / w.usd);
      c.pick.setAttribute('aria-pressed', String(on));
      c.pick.textContent = measuring ? (on ? '✓ En uso' : 'Usar esta') : on ? '✓ En gráfica' : full ? 'Máximo ' + MAX : 'A la gráfica';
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
  const chart = { open: false, tab: 'comparar', o: [...article.comparar.obras], unit: article.medir.obra, examples: true };
  const amountText = v => nf(v, Number.isInteger(v) ? 0 : 1);
  const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const isArticle = () => chart.tab === 'comparar' ? same(chart.o, article.comparar.obras)
    : chart.unit === article.medir.obra && state.amount === article.medir.monto && chart.examples;
  const autoTitle = () => {
    if (isArticle()) return article[chart.tab].titulo;
    if (chart.tab === 'comparar') return 'Obras de Chile, en millones de dólares';
    const w = bySlug.get(chart.unit);
    return '¿Cuántas veces cabe ' + w.kind + ' ' + w.name + '?';
  };
  const picture = (width, theme, pad, style) => {
    const named = article.medir.ejemplos.find(e => e.monto === state.amount);
    const amounts = [...(state.amount > 0 && !(chart.examples && named) ? [{ monto: state.amount, nombre: 'Tu monto' }] : []), ...(chart.examples ? article.medir.ejemplos : [])];
    const rows = Graficos.build(chart.tab, { works: chart.o.map(id => bySlug.get(id).raw), unit: bySlug.get(chart.unit).raw, amounts });
    const notes = rows.length ? Graficos.footnotes(chart.tab, data, rows) : [chart.tab === 'comparar' ? 'Todavía no hay obras. Toca "A la gráfica" en cualquiera de la lista.' : 'Escribe un monto arriba.'];
    return { rows, ...Graficos.draw(chart.tab, rows, { width, theme, pad, style, title: rows.length ? autoTitle() : '', notes }) };
  };
  let drawn = null;
  const GUTTER = 34; // room at the right for the buttons that take a work out
  const drawChart = () => {
    const width = Math.floor($('plot').clientWidth), comparing = chart.tab === 'comparar';
    if (!chart.open || !width) return;
    drawn = picture(width - (comparing ? GUTTER : 0), 'oscuro', 0);
    $('plot').innerHTML = drawn.svg; // draw() escapes every text
    if (comparing) drawn.rows.forEach((r, i) => $('plot').append(el('button', { type: 'button', class: 'out', style: 'top:' + drawn.tops[i] + 'px', 'aria-label': 'Quitar ' + r.work.name, onclick: () => { choose(r.id); $('plot').querySelector('.out')?.focus(); } }, '✕')));
    const works = drawn.rows.length ? [...new Set(drawn.rows.map(r => r.work))].map(w => bySlug.get(slug(w))) : [];
    const table = comparing ? [['Obra', 'Monto', 'Tamaño', 'Por unidad', 'El monto es', 'Estado'], ...works.map(w => [w.kind + ' ' + w.name, money(w.usd), sizeText(w), perUnit(w), w.tipo + (Graficos.caveat(w.raw) ? '; ' + Graficos.caveat(w.raw) : ''), w.state || 'no informado'])]
      : [['Monto', 'Cuántas caben'], ...drawn.rows.map(r => [r.label, r.text])];
    const line = (cells, tag) => el('tr', {}, ...cells.map(t => el(tag, {}, t)));
    $('chartTable').replaceChildren(el('thead', {}, line(table[0], 'th')), el('tbody', {}, ...table.slice(1).map(cells => line(cells, 'td'))));
  };
  const renderPanel = () => {
    const comparing = chart.tab === 'comparar';
    $('panel').hidden = !chart.open;
    document.body.classList.toggle('with-panel', chart.open);
    $('togglePanel').setAttribute('aria-expanded', String(chart.open));
    $('togglePanel').textContent = chart.open ? 'Ocultar gráficas' : 'Ver gráficas';
    $('tray').hidden = chart.open || isArticle() || comparing && !chart.o.length;
    $('trayText').textContent = comparing ? chart.o.length + (chart.o.length === 1 ? ' obra' : ' obras') + ' en la gráfica' : 'Midiendo con ' + bySlug.get(chart.unit).name;
    for (const b of $('panel').querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed', String(b.dataset.tab === chart.tab));
    $('chartHint').textContent = comparing ? 'Suma obras desde la lista con "A la gráfica" y quítalas con la ✕.' : 'Escribe un monto y mira cuántas veces cabe una obra. Para cambiar la obra, toca "Usar esta" en la lista.';
    $('examplesRow').hidden = $('amountRow').hidden = comparing;
    if (document.activeElement !== $('amount2')) $('amount2').value = $('amount').value;
    $('examples').checked = chart.examples;
    $('fromArticle').hidden = isArticle();
    $('clearChart').hidden = !comparing || !chart.o.length;
    drawChart();
  };
  const choose = id => {
    if (chart.tab === 'medir') chart.unit = id;
    else if (chart.o.includes(id)) chart.o = chart.o.filter(x => x !== id);
    else if (chart.o.length < MAX) chart.o.push(id);
    render();
  };
  const wide = matchMedia('(min-width: 1100px)'); // below this the panel covers the list
  const openPanel = open => {
    chart.open = open;
    render();
    if (!wide.matches) (open ? $('closePanel') : $('togglePanel')).focus();
  };

  // ---- a chart as a link
  const link = () => {
    const q = new URLSearchParams(chart.tab === 'comparar' ? { g: 'comparar', o: chart.o.join(',') } : { g: 'medir', o: chart.unit, m: String(state.amount), ...(chart.examples ? {} : { ej: '0' }) });
    return location.origin + location.pathname + '?' + q;
  };
  const openLink = () => {
    const q = new URLSearchParams(location.search), ids = [...new Set((q.get('o') || '').split(','))].filter(id => bySlug.has(id));
    const amount = parseFloat(q.get('m'));
    if (q.get('g') === 'comparar') chart.o = ids.slice(0, MAX);
    else if (q.get('g') === 'medir') {
      chart.tab = 'medir';
      if (ids.length) chart.unit = ids[0];
      chart.examples = q.get('ej') !== '0';
      if (amount >= 0) { state.amount = amount; $('amount').value = amountText(amount); }
    } else return false;
    return true;
  };

  for (const b of $('panel').querySelectorAll('[data-tab]')) b.addEventListener('click', () => { chart.tab = b.dataset.tab; render(); });
  $('togglePanel').addEventListener('click', () => openPanel(!chart.open));
  $('openPanel').addEventListener('click', () => openPanel(true));
  $('closePanel').addEventListener('click', () => openPanel(false));
  $('panel').addEventListener('keydown', e => e.key === 'Escape' && openPanel(false));
  $('examples').addEventListener('change', e => { chart.examples = e.target.checked; renderPanel(); });
  $('amount2').addEventListener('input', e => setAmount(e.target.value));
  $('clearChart').addEventListener('click', () => { chart.o = []; render(); });
  $('fromArticle').addEventListener('click', () => {
    if (chart.tab === 'comparar') chart.o = [...article.comparar.obras];
    else { chart.unit = article.medir.obra; chart.examples = true; state.amount = article.medir.monto; $('amount').value = amountText(state.amount); }
    render();
  });

  // tooltip: same text for pointer and keyboard
  const showTip = e => {
    const node = e.target.closest?.('[data-i]'), row = node && drawn.rows[node.dataset.i];
    $('tip').hidden = !row;
    if (!row) return;
    const w = bySlug.get(slug(row.work)), box = $('plot').getBoundingClientRect(), mark = (node.querySelector('.m') || node).getBoundingClientRect();
    $('tip').replaceChildren(el('strong', {}, chart.tab === 'medir' ? row.text + (row.text === '1,0' ? ' vez' : ' veces') : row.text),
      ...[chart.tab === 'medir' ? row.label : row.work.name, w.kind + ', ' + sizeText(w), (w.tipo === 'costo final' ? 'Costo final' : 'Monto ' + w.tipo) + (w.state ? '. Estado: ' + w.state : ''), Graficos.caveat(w.raw) && '* ' + cap(Graficos.caveat(w.raw))].filter(Boolean).map(t => el('span', {}, t)));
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
  $('togglePanel').hidden = false;
  chart.open = openLink() || wide.matches;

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
