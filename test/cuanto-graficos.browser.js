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
  const texts = p => p.$$eval('#plot text', t => t.map(x => x.textContent).join(' '));
  const marks = () => page.$$eval('#plot [data-i]', x => x.length);
  const open = async (url, p = page) => { await p.goto(url); await p.waitForSelector('#panel:not([hidden])', { state: 'attached' }); await p.evaluate(() => document.fonts.ready); };
  const copied = async () => { await page.click('#copyLink'); return page.evaluate(() => navigator.clipboard.readText()); };
  const save = async name => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#savePng')]);
    const file = path.join(OUT, name + '.png');
    await download.saveAs(file);
    A.equal(fs.readFileSync(file).readUInt32BE(16), 1800, 'image width');
  };
  const card = name => page.locator('.card', { has: page.locator('h3', { hasText: name }) });

  const add = name => card(name).getByText('A la gráfica').click();
  const labels = () => page.$$eval('#plot [data-i]', g => g.map(x => x.getAttribute('aria-label').replace(/:.*/, '')));
  const settle = () => page.waitForTimeout(500);

  // both side panels start open and fold; the one of the charts starts empty
  await open(URL_);
  A.ok(await page.isVisible('#grid') && await page.isVisible('#blank') && !await page.isVisible('#made'));
  for (const [fold, body] of [['#foldPanel', '#panelBody'], ['#foldSide', '#sideBody']]) {
    const before = (await page.locator('main').boundingBox()).width;
    await page.click(fold); await settle();
    A.ok(!await page.isVisible(body) && await page.isVisible(fold), 'folds and leaves its button');
    A.ok((await page.locator('main').boundingBox()).width > before + 150, 'the list takes the room');
    await page.click(fold); await settle();
    A.ok(await page.isVisible(body));
  }

  // a work comes in with its button or dragged, and opens the panel if it was folded
  await page.click('#foldPanel');
  await add('Las Galaxias, Hualqui'); await settle();
  A.ok(await page.isVisible('#made'));
  await card('Ribera Sur, Buin').locator('.num').dragTo(page.locator('#plot'));
  await add('Mil Colores, Alto Hospicio');
  A.deepEqual(await labels(), ['Las Galaxias, Hualqui', 'Ribera Sur, Buin', 'Mil Colores, Alto Hospicio']);

  // the order: mouse on the row, then the keyboard on the handle
  const row = async i => (await page.locator(`#plot [data-i="${i}"]`).boundingBox());
  const [a, b] = [await row(0), await row(2)];
  await page.mouse.move(a.x + 60, a.y + 10); await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(a.x + 60, a.y + 10 + (b.y + b.height - 6 - a.y - 10) * k / 12);
  await page.mouse.up();
  A.deepEqual(await labels(), ['Ribera Sur, Buin', 'Mil Colores, Alto Hospicio', 'Las Galaxias, Hualqui'], 'dragged to the end');
  await page.focus('.grip >> nth=2'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  A.deepEqual(await labels(), ['Las Galaxias, Hualqui', 'Ribera Sur, Buin', 'Mil Colores, Alto Hospicio'], 'the keyboard moves it back and keeps the focus');
  const links = [await copied()];

  // the other chart uses the same works
  await page.click('[data-tab=medir]');
  A.equal(await page.inputValue('#unit'), 'jardin-las-galaxias-hualqui');
  A.deepEqual((await labels()).map(t => t.split(',')[0]), ['Tu monto', 'Jardín infantil Ribera Sur', 'Jardín infantil Mil Colores']);
  await page.fill('#amount2', '768');
  A.equal(await page.inputValue('#amount'), '768', 'both boxes hold the same amount');
  A.match(await texts(page), /1\.000/, '768 / 0,768');
  await page.selectOption('#unit', 'jardin-ribera-sur-buin');
  A.match(await texts(page), /733/, '768 / 1,048');
  links.push(await copied());
  await page.click('[data-tab=comparar]');
  A.equal(await marks(), 3, 'coming back keeps the works');
  await page.click('.out >> nth=0');
  A.equal(await marks(), 2, 'the cross takes one out');
  await page.click('#clearChart');
  A.ok(await page.isVisible('#blank'));

  // the two charts of the article
  await page.click('#fromArticle');
  A.equal(await marks(), ARTICLE.comparar.obras.length);
  A.ok((await texts(page)).startsWith('De un jardín en Buin'));
  await save('1-comparar-obras');
  links.push(await copied());
  await page.click('#clearChart');
  await page.click('[data-tab=medir]');
  await page.click('#fromArticle');
  A.match(await texts(page), /18 liceos como el de/);
  A.equal(await marks(), 4);
  await save('2-medir-con-una-obra');
  links.push(await copied());
  await page.focus('#plot [data-i="3"]');
  A.match(await page.innerText('#tip'), /83 veces/, 'the keyboard shows the detail');
  await add('Las Galaxias, Hualqui');
  A.ok(!(await texts(page)).includes('18 liceos como'), 'an edited chart drops the title of the article');
  await page.click('#clearChart');
  await add('Las Galaxias, Hualqui');
  await page.fill('#amount', '0');
  A.match(await texts(page), /Escribe un monto/);

  for (const link of links) { await open(link); A.equal(await copied(), link, 'a link opens the same chart'); }
  await open(URL_ + '?g=comparar&o=metro-linea-7,noexiste,constructor');
  A.equal(await marks(), 1, 'unknown works are ignored');
  await open(URL_ + '?g=otra');
  A.ok(await page.isVisible('#blank'));

  // small screens: the panel covers the list
  for (const width of [360, 390, 768, 1100]) {
    await page.setViewportSize({ width, height: 800 });
    for (const link of links) {
      await open(link);
      A.ok(await page.isVisible('#panel'));
      A.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `sideways scroll at ${width}`);
      A.ok(await page.evaluate(() => { const p = document.getElementById('panelBody'); return p.scrollWidth <= p.clientWidth && [...p.querySelectorAll('svg text')].every(t => t.getBoundingClientRect().right <= p.getBoundingClientRect().right); }), `text cut at ${width}`);
    }
    if (width < 1100) {
      await page.focus('#foldPanel'); await page.keyboard.press('Escape'); await settle();
      A.ok(!await page.isVisible('#panel') && await page.isVisible('#tray'), 'the bar at the bottom brings it back');
      await page.click('#openPanel'); await settle();
      A.ok(await page.isVisible('#panelBody'));
    }
  }

  // a finger on the handle
  const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const touch = await phone.newPage();
  await open(URL_, touch);
  A.ok(!await touch.isVisible('#panel'), 'a phone starts with the list');
  await open(links[2], touch);
  const names = () => touch.$$eval('#plot [data-i]', g => g.map(x => x.getAttribute('aria-label')));
  const before = await names(), grip = await touch.locator('.grip >> nth=0').boundingBox();
  const cdp = await phone.newCDPSession(touch), at = dy => [{ x: grip.x + 12, y: grip.y + 20 + dy }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let dy = 10; dy <= 90; dy += 10) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(dy) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  A.deepEqual((await names()).slice(0, 2), [before[1], before[0]], 'the finger moves the row');
  A.deepEqual(errors, []);
  await browser.close();
  server.close();
  console.log('ok  charts in the browser; images in ' + OUT);
})().catch(e => { console.error(e); process.exit(1); });
