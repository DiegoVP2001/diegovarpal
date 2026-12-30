// node --test test/cuanto-graficos.test.js
// Recomputes every figure from the data, without the chart code, and compares.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../src/cuanto-graficos.js');
const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', name), 'utf8'));
const data = read('cuanto.json'), presets = read('cuanto-graficos.json');
const bySlug = new Map(data.works.map(w => [G.slug(w), w]));
const base = { works: [], amount: 100, amounts: [100], base: 'tipo', cats: [], cat: 'liceo', filtered: data.works, desc: false, log: false };
const near = (a, b) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${a} != ${b}`);

test('every work has its own link name', () => assert.equal(bySlug.size, data.works.length));

test('the published medians match the works', () => {
  for (const [id, c] of Object.entries(data.categories)) {
    if (!c.reference_usd_millions) continue;
    const works = data.works.filter(w => w.category === id);
    assert.equal(works.length, c.cases, id);
    const m = G.median(works.map(w => c.per_unit ? w.usd_millions / w.size : w.usd_millions));
    assert.ok(Math.abs(m / c.reference_usd_millions - 1) < 0.001, `${id}: ${m} vs ${c.reference_usd_millions}`); // works are rounded to US$1,000
  }
});

test('comparing works keeps each amount and sorts them', () => {
  const works = [...data.works].reverse();
  const rows = G.build('obras', data, { ...base, works });
  assert.deepEqual(rows.map(r => r.value), data.works.map(w => w.usd_millions).sort((a, b) => a - b));
  assert.deepEqual(G.build('obras', data, { ...base, works, desc: true }).map(r => r.value), rows.map(r => r.value).reverse());
});

test('how many fit: amount divided by the median or by the work', () => {
  for (const amount of [1, 180, 550]) {
    for (const r of G.build('caben', data, { ...base, amount })) near(r.value * data.categories[r.id].reference_usd_millions, amount);
    for (const r of G.build('caben', data, { ...base, amount, base: 'obras', works: data.works })) near(r.value * r.work.usd_millions, amount);
  }
  assert.ok(!G.build('caben', data, base).some(r => !data.categories[r.id].reference_usd_millions));
});

test('cost per unit leaves out works without a size', () => {
  for (const cat of Object.keys(data.categories)) {
    const rows = G.build('unidad', data, { ...base, cat });
    assert.equal(rows.length, data.works.filter(w => w.category === cat && w.size).length);
    for (const r of rows) near(r.value * r.work.size, r.work.usd_millions);
  }
});

test('the dots show every work once', () => {
  const rows = G.build('puntos', data, base);
  assert.equal(rows.flatMap(r => r.points).length, data.works.length);
});

test('squares: the closing figures of the article', () => {
  const liceo = bySlug.get('liceo-jose-de-la-cruz-miranda-canete-en-obra');
  const rows = G.build('cuadros', data, { ...base, works: [liceo], amounts: [550, 180] });
  assert.deepEqual(rows.map(r => r.text), ['5,9', '18']);
  assert.equal(G.squareSize(rows), 1);
  assert.equal(G.squareSize(G.build('cuadros', data, { ...base, works: [bySlug.get('jardin-las-galaxias-hualqui')], amounts: [2528] })), 100);
});

test('amounts that leave out VAT always carry the asterisk and its note', () => {
  const works = data.works.filter(w => (w.includes || '').startsWith('sin IVA'));
  assert.equal(works.length, 5);
  const o = { ...base, works }, rows = G.build('obras', data, o), notes = G.footnotes('obras', data, o, rows).join('\n');
  for (const r of rows) assert.ok(r.label.endsWith('*'));
  for (const type of ['obras', 'puntos']) {
    const text = G.footnotes(type, data, o, G.build(type, data, o)).join('\n');
    for (const w of works) assert.ok(text.includes(w.name), `${type}: ${w.name}`);
  }
  assert.match(notes, /Sin IVA/);
  assert.ok(!G.star(data.works.find(w => w.includes === 'con IVA')).endsWith('*'));
});

test('bars start at zero and keep proportion; titles cannot inject markup', () => {
  const works = ['liceo-jose-de-la-cruz-miranda-canete-en-obra', 'metro-linea-7'].map(s => bySlug.get(s));
  const rows = G.build('obras', data, { ...base, works });
  const { svg } = G.draw('obras', rows, { width: 900, theme: 'claro', title: '<script>x</script>', notes: [] });
  assert.ok(!svg.includes('<script'));
  const lengths = [...svg.matchAll(/class="m" d="M[\d.]+ [\d.]+h([\d.]+)q([\d.]+)/g)].map(m => +m[1] + +m[2]);
  assert.equal(lengths.length, 2);
  assert.ok(Math.abs(lengths[1] / lengths[0] / (2528 / 30.567) - 1) < 0.02);
  assert.ok(!/NaN|undefined/.test(svg));
});

test('the article presets only name works that exist', () => {
  assert.equal(new Set(presets.map(p => p.t)).size, presets.length);
  for (const p of presets) for (const s of p.o || []) assert.ok(bySlug.has(s), s);
  for (const p of presets.filter(p => /\d+ obras/.test(p.t))) assert.ok(p.t.includes(data.works.length + ' obras'));
});
