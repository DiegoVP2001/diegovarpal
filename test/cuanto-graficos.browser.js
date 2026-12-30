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
const PRESETS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'cuanto-graficos.json'), 'utf8'));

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
  const open = async (url, p = page) => { await p.goto(url); await p.waitForSelector('#views:not([hidden])'); await p.evaluate(() => document.fonts.ready); };

  await open(URL_);
  A.ok(await page.isVisible('#grid') && !await page.isVisible('#charts'), 'the list comes first');
  await page.click('[data-view=graficos]');
  A.ok(!await page.isVisible('#grid'));

  const links = [];
  for (const [i, preset] of PRESETS.entries()) {
    await page.click(`#presets button[data-n="${i}"]`);
    A.equal(await page.inputValue('#chartTitle'), preset.t);
    await page.click('#copyLink');
    links.push(await page.evaluate(() => navigator.clipboard.readText()));
    const other = await context.newPage();
    await open(links[i], other);
    A.equal(await texts(other), await texts(page), 'a link opens the same chart: ' + preset.t);
    await other.close();
    for (const theme of ['claro', 'oscuro']) {
      await page.selectOption('#theme', theme);
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#savePng')]);
      const file = path.join(OUT, `${i + 1}-${download.suggestedFilename().replace('.png', '')}-${theme}.png`);
      await download.saveAs(file);
      A.equal(fs.readFileSync(file).readUInt32BE(16), 1800, 'image width');
    }
  }

  await page.click('#presets button[data-n="0"]');
  A.equal(await marks(), PRESETS[0].o.length);
  await page.fill('#addWork', 'Línea 8 (proyecto) · Metro');
  A.equal(await marks(), PRESETS[0].o.length + 1, 'add a work');
  A.notEqual(await page.inputValue('#chartTitle'), PRESETS[0].t, 'an edited preset drops its title');
  await page.click('#chosen button >> nth=0');
  A.equal(await marks(), PRESETS[0].o.length, 'remove a work');

  await page.click('#types [data-g=puntos]');
  await page.fill('#search', 'arica');
  A.equal(await marks(), 4, 'the filters reach the chart');
  await page.fill('#search', '');
  await page.click('#types [data-g=caben]');
  await page.fill('#amount', '1.000');
  A.ok((await texts(page)).includes('1.000 millones'));
  await page.fill('#amount', '0');
  A.ok((await texts(page)).includes('nada que dibujar'));

  await open(URL_ + '?g=obras&o=metro-linea-7,noexiste&t=' + encodeURIComponent('<img src=x onerror=window.X=1>'));
  A.equal(await page.evaluate(() => window.X), undefined, 'a title in a link is only text');
  A.equal(await marks(), 1, 'unknown works are ignored');
  await open(URL_ + '?g=constructor');
  A.ok(await page.isVisible('#grid'), 'an unknown chart leaves the list');

  await open(links[0]);
  await page.focus('#plot [data-i="2"]');
  A.match(await page.innerText('#tip'), /US\$30,6 M/);
  await page.keyboard.press('Enter');
  A.equal(await page.$$eval('#plot .m[fill="#ff5a1f"]', x => x.length), 1, 'Enter highlights one row');
  await page.click('[data-view=lista]');
  A.equal(await page.$$eval('#grid .card', x => x.length), 24);

  for (const width of [360, 768]) {
    await page.setViewportSize({ width, height: 800 });
    for (const link of links) {
      await open(link);
      A.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `sideways scroll at ${width}`);
    }
  }
  A.deepEqual(errors, []);
  await browser.close();
  server.close();
  console.log('ok  charts in the browser; images in ' + OUT);
})().catch(e => { console.error(e); process.exit(1); });
