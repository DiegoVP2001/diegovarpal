// node --test test/cuanto-graficos.test.js
// Recomputes every figure from the data, without the chart code, and compares.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../src/cuanto-graficos.js');
const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', name), 'utf8'));
const data = read('cuanto.json'), article = read('cuanto-graficos.json');
const bySlug = new Map(data.works.map(w => [G.slug(w), w]));
const near = (a, b) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const draw = (type, list, width = 900) => G.draw(type, list, { width, theme: 'claro', title: 'x', notes: [] }).svg;

test('every work has its own link name', () => assert.equal(bySlug.size, data.works.length));

test('the published medians match the works', () => {
  const median = list => { const s = list.sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  for (const [id, c] of Object.entries(data.categories)) {
    if (!c.reference_usd_millions) continue;
    const works = data.works.filter(w => w.category === id);
    assert.equal(works.length, c.cases, id);
    const m = median(works.map(w => c.per_unit ? w.usd_millions / w.size : w.usd_millions));
    assert.ok(Math.abs(m / c.reference_usd_millions - 1) < 0.001, `${id}: ${m} vs ${c.reference_usd_millions}`); // works are rounded to US$1,000
  }
});

test('comparing works keeps each amount, from less to more', () => {
  const rows = G.build('comparar', { works: [...data.works].reverse() });
  assert.deepEqual(rows.map(r => r.value), data.works.map(w => w.usd_millions).sort((a, b) => a - b));
});

test('how many times a work fits: the amount divided by its cost, for the 85 works', () => {
  const amounts = [1, 180, 550].map(monto => ({ monto, nombre: 'x' }));
  for (const unit of data.works) for (const r of G.build('medir', { unit, amounts })) near(r.value * unit.usd_millions, +r.id);
});

test('the figures of the article', () => {
  for (const s of [...article.comparar.obras, article.medir.obra]) assert.ok(bySlug.has(s), s);
  const rows = G.build('medir', { unit: bySlug.get(article.medir.obra), amounts: article.medir.ejemplos });
  assert.deepEqual(rows.map(r => r.text), ['5,9', '18', '33', '83']);
  // the examples that are works of the list use the amount of the list
  for (const [name, slug] of [['Puente Chacao', 'chacao-chacao-colgante'], ['Línea 7 del Metro', 'metro-linea-7']]) assert.equal(article.medir.ejemplos.find(e => e.nombre === name).monto, bySlug.get(slug).usd_millions);
  const costs = article.comparar.obras.map(s => bySlug.get(s).usd_millions);
  assert.equal(Math.round(Math.max(...costs) / Math.min(...costs) / 100) * 100, 2400);
});

test('the drawing has one square per work, and groups them when they are too many', () => {
  const liceo = G.build('medir', { unit: bySlug.get(article.medir.obra), amounts: [{ monto: 550, nombre: 'x' }] });
  assert.equal([...draw('medir', liceo).matchAll(/rx="2" fill="#ff5a1f"/g)].length, 18);
  const garden = G.build('medir', { unit: bySlug.get('jardin-las-galaxias-hualqui'), amounts: [{ monto: 2528, nombre: 'x' }] });
  assert.equal(G.squareSize(garden), 100);
  assert.match(G.footnotes('medir', data, garden).join(), /son 100 obras/);
});

test('amounts that leave out VAT always carry the asterisk and its note', () => {
  const works = data.works.filter(w => (w.includes || '').startsWith('sin IVA'));
  assert.equal(works.length, 5);
  const rows = G.build('comparar', { works }), notes = G.footnotes('comparar', data, rows).join('\n');
  for (const r of rows) { assert.ok(r.label.endsWith('*')); assert.ok(notes.includes(r.work.name)); }
  assert.match(notes, /Sin IVA/);
  assert.match(G.footnotes('medir', data, G.build('medir', { unit: works[0], amounts: [{ monto: 550, nombre: 'x' }] })).join(), /Sin IVA/);
  assert.ok(!G.star(data.works.find(w => w.includes === 'con IVA')).endsWith('*'));
});

test('bars keep proportion from zero; very different costs use dots and say so', () => {
  const pick = (...slugs) => G.build('comparar', { works: slugs.map(s => bySlug.get(s)) });
  const near2 = pick('liceo-jose-de-la-cruz-miranda-canete-en-obra', 'hosp-alta-curico');
  const lengths = [...draw('comparar', near2).matchAll(/class="m" d="M[\d.]+ [\d.]+h([\d.]+)q([\d.]+)/g)].map(m => +m[1] + +m[2]);
  assert.equal(lengths.length, 2);
  assert.ok(Math.abs(lengths[1] / lengths[0] / (near2[1].value / near2[0].value) - 1) < 0.02);
  const far = pick('jardin-ribera-sur-buin', 'metro-linea-7');
  assert.equal([...draw('comparar', far).matchAll(/<circle class="m"/g)].length, 2);
  assert.match(G.footnotes('comparar', data, far).join(), /diez veces/);
  assert.doesNotMatch(G.footnotes('comparar', data, near2).join(), /diez veces/);
});

test('a title cannot inject markup and nothing is left undefined', () => {
  const { svg } = G.draw('comparar', G.build('comparar', { works: data.works.slice(0, 1) }), { width: 380, theme: 'oscuro', title: '<script>x</script>', notes: [] });
  assert.ok(!svg.includes('<script') && !/NaN|undefined/.test(svg));
});
