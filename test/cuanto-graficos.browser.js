// node test/cuanto-graficos.browser.js [folder for the images]
// Drives the real page in Chromium: links, images, filters, keyboard. Needs the "playwright" package.
const { chromium } = require('playwright');
const A = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const PUBLIC = path.join(__dirname, '..', 'public');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'graficos-'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let file = path.join(PUBLIC, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (file.endsWith(path.sep)) file += 'index.html';
  fs.readFile(file, (error, body) => { res.writeHead(error ? 404 : 200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(body); });
});
const ARTICLE = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'cuanto-graficos.json'), 'utf8'));

(async () => {
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const URL_ = `http://127.0.0.1:${server.address().port}/cuanto-cuesta/`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const texts = p => p.$$eval('#plot text', t => t.map(x => x.textContent).join('|'));
  const marks = () => page.$$eval('#plot [data-i]', x => x.length);
  const open = async (url, p = page) => { await p.goto(url); await p.waitForSelector('#togglePanel:not([hidden])'); await p.evaluate(() => document.fonts.ready); };
  const copied = async () => { await page.click('#copyLink'); return page.evaluate(() => navigator.clipboard.readText()); };
  const save = async name => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#savePng')]);
    const file = path.join(OUT, name + '.png');
    await download.saveAs(file);
    A.equal(fs.readFileSync(file).readUInt32BE(16), 1800, 'image width');
  };
  const card = name => page.locator('.card', { has: page.locator('h3', { hasText: name }) });

  // the list and the panel, side by side
  await open(URL_);
  A.ok(await page.isVisible('#grid') && await page.isVisible('#panel'), 'both at once');
  await page.click('#closePanel');
  A.ok(!await page.isVisible('#panel') && await page.isVisible('#grid'));
  await page.click('#togglePanel');
  A.ok(await page.isVisible('#panel'));

  // first chart: as in the article, then one made from the list
  A.ok((await texts(page)).startsWith('De un jardín en Buin'));
  A.equal(await marks(), ARTICLE.comparar.obras.length);
  await save('1-comparar-obras');
  const links = [await copied()];
  await card('Las Galaxias, Hualqui').getByText('A la gráfica').click();
  A.equal(await marks(), ARTICLE.comparar.obras.length + 1, 'a card adds its work');
  A.ok((await texts(page)).startsWith('Obras de Chile'), 'an edited chart drops the title of the article');
  await page.click('.out >> nth=0');
  A.equal(await marks(), ARTICLE.comparar.obras.length, 'the cross takes it out');
  await page.click('#clearChart');
  A.equal(await marks(), 0);
  A.ok((await texts(page)).includes('Todavía no hay obras'));
  await page.fill('#search', 'arica');
  for (const b of await page.$$('#grid .card .actions button:nth-child(2)')) await b.click();
  A.equal(await marks(), 4, 'search, then add');
  links.push(await copied());
  await page.fill('#search', '');
  await page.click('#fromArticle');
  A.equal(await marks(), ARTICLE.comparar.obras.length);

  // second chart
  await page.click('[data-tab=medir]');
  A.match(await texts(page), /Tu monto, US\$100\sM/);
  await page.click('#fromArticle');
  A.equal(await page.inputValue('#amount'), '550');
  A.match(await texts(page), /18 liceos como el de/);
  await save('2-medir-con-una-obra');
  links.push(await copied());
  await card('Las Galaxias, Hualqui').getByText('Usar esta').click();
  A.match(await texts(page), /716/, '550 / 0,768');
  await page.uncheck('#examples');
  A.equal(await marks(), 1);
  links.push(await copied());
  await page.fill('#amount2', '768');
  A.equal(await page.inputValue('#amount'), '768', 'both boxes hold the same amount');
  A.match(await texts(page), /1\.000/);
  await page.fill('#amount', '0');
  A.match(await texts(page), /Escribe un monto/);

  // every link opens the same chart
  await open(URL_);
  for (const link of links) {
    await open(link);
    const before = await texts(page);
    A.equal(await copied(), link);
    A.ok(before.length > 40, link);
  }
  await open(URL_ + '?g=comparar&o=metro-linea-7,noexiste,constructor');
  A.equal(await marks(), 1, 'unknown works are ignored');
  await open(URL_ + '?g=otra');
  A.equal(await marks(), ARTICLE.comparar.obras.length);

  await page.focus('#plot [data-i="2"]');
  A.match(await page.innerText('#tip'), /US\$30,6 M/, 'the keyboard shows the detail');

  // small screens: the panel covers the list and closes with Escape
  for (const width of [360, 390, 768, 1100]) {
    await page.setViewportSize({ width, height: 800 });
    for (const link of links) {
      await open(link);
      A.ok(await page.isVisible('#panel'));
      A.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `sideways scroll at ${width}`);
      A.ok(await page.evaluate(() => { const p = document.getElementById('panel'); return p.scrollWidth <= p.clientWidth && [...p.querySelectorAll('svg text')].every(t => t.getBoundingClientRect().right <= p.getBoundingClientRect().right); }), `text cut at ${width}`);
    }
    if (width < 1100) {
      await page.keyboard.press('Escape');
      await page.focus('#closePanel'); await page.keyboard.press('Escape');
      A.ok(!await page.isVisible('#panel'));
      A.ok(await page.isVisible('#tray'), 'the bar at the bottom brings it back');
      await page.click('#openPanel');
      A.ok(await page.isVisible('#panel'));
    }
  }
  await page.setViewportSize({ width: 390, height: 800 });
  await open(URL_);
  A.ok(!await page.isVisible('#panel'), 'a phone starts with the list');
  A.deepEqual(errors, []);
  await browser.close();
  server.close();
  console.log('ok  charts in the browser; images in ' + OUT);
})().catch(e => { console.error(e); process.exit(1); });
