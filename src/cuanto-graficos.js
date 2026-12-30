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
  const median = list => {
    const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  // "con IVA" is the normal case; the rest changes what the amount covers, so it gets an asterisk
  const caveat = w => w.includes && w.includes !== 'con IVA' ? w.includes : '';
  const star = w => w.name + (caveat(w) ? '*' : '');

  // ---- rows: { id, label, sub, value, text, tip }
  const workRow = (w, value, text) => ({ id: slug(w), label: star(w), sub: w.kind_of_work, value, text, work: w });
  const rows = {
    obras: (data, o) => o.works.map(w => workRow(w, w.usd_millions, money(w.usd_millions))),
    caben: (data, o) => o.base === 'obras'
      ? o.works.map(w => workRow(w, o.amount / w.usd_millions, times(o.amount / w.usd_millions)))
      : Object.entries(data.categories).filter(([id, c]) => c.reference_usd_millions && (!o.cats.length || o.cats.includes(id)))
        .map(([id, c]) => ({
          id, label: c.per_unit && id !== 'vivienda' ? c.plural : c.title, value: o.amount / c.reference_usd_millions, text: times(o.amount / c.reference_usd_millions),
          sub: 'Mediana: ' + unitMoney(c.reference_usd_millions) + (c.per_unit ? ' por ' + c.unit : ''),
        })),
    unidad: (data, o) => data.works.filter(w => w.category === o.cat && w.size)
      .map(w => workRow(w, w.usd_millions / w.size, unitMoney(w.usd_millions / w.size))),
    puntos: (data, o) => Object.entries(data.categories).map(([id, c]) => {
      const points = o.filtered.filter(w => w.category === id).map(w => workRow(w, w.usd_millions, money(w.usd_millions)));
      return { id, label: c.title, sub: points.length + (points.length === 1 ? ' obra' : ' obras'), points, value: points.length ? median(points.map(p => p.value)) : 0 };
    }).filter(r => r.points.length),
    cuadros: (data, o) => o.works.length ? o.amounts.map(a => ({ id: String(a), label: (o.names?.[a] ? o.names[a] + ', ' : '') + money(a).replace(/,0 M$/, ' M'), value: a / o.works[0].usd_millions, text: times(a / o.works[0].usd_millions), work: o.works[0] })) : [],
  };
  const build = (type, data, o) => rows[type](data, o).sort((a, b) => (o.desc ? -1 : 1) * (a.value - b.value));

  // what the reader must know to compare fairly; always drawn with the chart
  const footnotes = (type, data, o, list) => {
    const out = [];
    const used = type === 'puntos' ? list.flatMap(r => r.points.map(p => p.work)) : type === 'caben' && o.base !== 'obras'
      ? data.works.filter(w => list.some(r => r.id === w.category)) : [...new Set(list.map(r => r.work))];
    if (type === 'caben' && o.base !== 'obras') out.push('Uso la mediana, o sea, el caso del medio de cada tipo. Cada fila es por separado, no se suman.');
    if (type === 'puntos') out.push('Cada punto es una obra. La raya marca la mediana, si hay tres obras o más.');
    if (type === 'cuadros' && list.length) out.push('Cada cuadro ' + (squareSize(list) === 1 ? 'es una obra' : 'son ' + nf(squareSize(list), 0) + ' obras') + ' como esta: ' + list[0].work.kind_of_work + ' ' + star(list[0].work) + ' (' + money(list[0].work.usd_millions) + (list[0].work.size ? ', ' + nf(list[0].work.size, Number.isInteger(list[0].work.size) ? 0 : 1) + ' ' + plural(list[0].work) : '') + ').');
    if (o.log && type !== 'cuadros' || type === 'puntos') out.push('Ojo con la escala: cada línea vale diez veces la anterior.');
    const starred = used.filter(caveat);
    if (type === 'puntos' || type === 'caben' && o.base !== 'obras') {
      const noTax = starred.filter(w => caveat(w).startsWith('sin IVA'));
      if (noTax.length) out.push('Sin IVA: ' + noTax.map(full).join('; ') + '.');
    } else {
      const groups = new Map();
      for (const w of starred) groups.set(caveat(w), [...(groups.get(caveat(w)) || []), full(w)]);
      for (const [text, names] of groups) out.push('* ' + text.charAt(0).toUpperCase() + text.slice(1) + ': ' + names.join('; ') + '.');
    }
    const final = used.filter(w => w.amount_kind === 'costo final').length;
    if (used.length) out.push(final === used.length ? 'Los montos son costos finales.' : final ? 'Solo ' + final + ' de ' + used.length + ' montos ' + (final === 1 ? 'es costo final' : 'son costos finales') + '; el resto son anuncios, contratos o presupuestos.' : 'Son montos anunciados, contratos o presupuestos, no costos finales.');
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
    oscuro: { bg: '#0e1013', ink: '#f1f2f4', muted: '#aab0ba', line: '#2b3038', mark: '#ff5a1f', rest: '#69717e' },
    claro: { bg: '#ffffff', ink: '#14181f', muted: '#545b66', line: '#dde1e6', mark: '#ff5a1f', rest: '#a3aab4' },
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
    for (const word of String(text).split(/\s+/)) {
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
  const tick = v => // the axis of small unit costs goes in thousands
    nf(v, v === 0 || v >= 10 || Number.isInteger(v) ? 0 : Math.max(1, -Math.floor(Math.log10(v) + 1e-9)));

  // returns { svg, height }; every mark with data-i answers to pointer and keyboard in the page
  const draw = (type, list, o) => {
    const W = o.width, c = themes[o.theme], pad = o.pad || 0, narrow = W - 2 * pad < 560;
    const X0 = pad, X1 = W - pad, out = [];
    const text = (x, y, t, { size = 14, weight = 400, fill = c.ink, anchor = 'start', family = BODY } = {}) =>
      out.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(t)}</text>`);
    let y = pad;
    const titleSize = narrow ? 22 : 26;
    for (const line of wrap(o.title, X1 - X0, titleSize, 700, HEAD)) { y += titleSize * 1.15; text(X0, y, line, { size: titleSize, weight: 700, family: HEAD }); }
    if (o.subtitle) for (const line of wrap(o.subtitle, X1 - X0, 14)) { y += 20; text(X0, y, line, { fill: c.muted }); }
    y += 18;
    const color = r => !o.mark || o.mark === r.id ? c.mark : c.rest;
    const group = (i, label, inner) => out.push(`<g data-i="${i}" tabindex="0" role="img" aria-label="${esc(label)}">${inner}</g>`);

    if (type === 'cuadros') {
      const n = squareSize(list), size = narrow ? 18 : 26, gap = 4, per = Math.floor((X1 - X0 + gap) / (size + gap));
      list.forEach((r, i) => {
        y += 30;
        text(X0, y, r.text, { size: 34, weight: 700, family: HEAD });
        text(X0 + measure(r.text, 34, 700, HEAD) + 10, y, r.label, { size: 15, fill: c.muted });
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
      const dots = type === 'puntos', log = dots || o.log;
      const labelW = narrow ? 0 : Math.min(290, (X1 - X0) * 0.36);
      const tail = dots ? 12 : Math.max(...list.map(r => measure(r.text, 15, 700, BODY))) + 14;
      const values = dots ? list.flatMap(r => r.points.map(p => p.value)) : list.map(r => r.value);
      const ref = o.amount && (type === 'obras' || dots) ? o.amount : null;
      const s = scale(ref ? [...values, ref] : values, X0 + labelW + (labelW ? 14 : 0) + (log ? 6 : 0), X1 - tail, log);
      const top = y + (ref ? 20 : 4);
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
        y += h;
      });
      for (const v of s.ticks) {
        const x = s.at(v);
        out.push(`<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${top}" y2="${y}" stroke="${c.line}"/>`);
        const t = tick(o.thousands ? v * 1000 : v), half = measure(t, 12, 400, BODY) / 2;
        text(Math.max(X0 + half, Math.min(x, X1 - half)), y + 16, t, { size: 12, fill: c.muted, anchor: 'middle' });
      }
      for (const { r, i, y: yy, h, mid, labels } of marks) {
        const m = mid.toFixed(1), side = labels.map(([l, ly, w, fill, size]) => {
          const at = out.length; text(X0, ly, l, { weight: w, fill, size }); return out.splice(at).join('');
        }).join('');
        if (dots) {
          out.push(side);
          if (r.points.length > 2) out.push(`<line x1="${s.at(r.value).toFixed(1)}" x2="${s.at(r.value).toFixed(1)}" y1="${mid - 11}" y2="${mid + 11}" stroke="${c.ink}" stroke-width="2"/>`);
          const placed = [];
          r.points.forEach((p, k) => {
            const x = s.at(p.value), lane = [0, -8, 8].find(d => !placed.some(q => q.d === d && Math.abs(q.x - x) < 10)) ?? 0;
            placed.push({ x, d: lane });
            group(i + '-' + k, p.label + ': ' + p.text, `<circle cx="${x.toFixed(1)}" cy="${(mid + lane).toFixed(1)}" r="12" fill="transparent"/><circle class="m" cx="${x.toFixed(1)}" cy="${(mid + lane).toFixed(1)}" r="5" fill="${color(p)}" stroke="${c.bg}" stroke-width="1.5"/>`);
          });
          continue;
        }
        const x = s.at(r.value), zero = s.at(s.ticks[0]);
        const width = Math.max(1.5, x - zero), k = Math.min(4, width / 2);
        // a bar needs a zero, and a logarithmic scale has none: there, a dot
        const mark = log ? `<circle class="m" cx="${x.toFixed(1)}" cy="${m}" r="7" fill="${color(r)}"/>`
          : `<path class="m" d="M${zero.toFixed(1)} ${mid - 9}h${(width - k).toFixed(1)}q${k} 0 ${k} ${k}v${18 - 2 * k}q0 ${k} ${-k} ${k}h${-(width - k).toFixed(1)}z" fill="${color(r)}"/>`;
        const at = out.length;
        text(x + (log ? 13 : 8), mid + 5, r.text, { size: 15, weight: 700 });
        group(i, r.label + ': ' + r.text, `<rect x="${X0}" y="${yy}" width="${X1 - X0}" height="${h}" fill="transparent"/>` + side + mark + out.splice(at).join(''));
      }
      if (ref) {
        const x = s.at(ref), label = money(ref).replace(/,0 M$/, ' M'), half = measure(label, 13, 600, BODY) / 2;
        out.push(`<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${top - 2}" y2="${y}" stroke="${c.muted}" stroke-width="1.5" stroke-dasharray="6 4" pointer-events="none"/>`);
        text(Math.min(Math.max(x, X0 + half), X1 - half), top - 8, label, { size: 13, weight: 600, anchor: 'middle' });
      }
      y += 34;
      if (o.axis) { text(X1 - tail, y, o.axis, { size: 12, fill: c.muted, anchor: 'end' }); y += 6; }
    }
    y += 4;
    for (const note of o.notes) for (const line of wrap(note, X1 - X0, 12)) { y += 17; text(X0, y, line, { size: 12, fill: c.muted }); }
    y += 8 + pad;
    const height = Math.ceil(y);
    return { height, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" width="${W}" height="${height}" role="group" aria-label="${esc(o.title)}">${o.style ? `<style>${o.style}</style>` : ''}<rect width="${W}" height="${height}" fill="${c.bg}"/>${out.join('')}</svg>` };
  };

  return { nf, money, times, unitMoney, plain, slug, median, caveat, star, build, footnotes, draw, squareSize, themes };
})();
if (typeof module !== 'undefined') module.exports = Graficos;
