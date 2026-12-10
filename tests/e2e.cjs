// End-to-end check with Playwright: desktop + iPhone size.
// Builds a test copy with tests/fixture-catalog.json (made-up products), serves it under /apartment-3d/
// like GitHub Pages does, and checks: the apartment loads, an IKEA product can be added and dragged,
// a shared link restores the arrangement, the app works offline, and the console stays clean.
// Then it smoke-tests the real build (dist/). Screenshots go to test-results/.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'test-results');
fs.mkdirSync(OUT, { recursive: true });
const BASE = '/apartment-3d/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

function serve(dir) {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (!u.startsWith(BASE)) { res.writeHead(404); return res.end(); }
    let f = path.join(dir, u.slice(BASE.length));
    if (f.endsWith(path.sep) || u === BASE) f = path.join(f, 'index.html');
    fs.readFile(f, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(buf);
    });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, url: `http://127.0.0.1:${srv.address().port}${BASE}` })));
}

let failures = 0;
const check = (ok, what) => { console.log(`${ok ? '  ✓' : '  ✗'} ${what}`); if (!ok) failures++; };

function watchConsole(page, bag) {
  page.on('console', m => { if (m.type() === 'error') bag.push(m.text()); });
  page.on('pageerror', e => bag.push(String(e)));
  page.on('requestfailed', r => { if (!r.url().includes('sw.js')) bag.push('request failed: ' + r.url()); });
}
const ready = page => page.waitForFunction(() => window.__app && document.querySelector('#view canvas') && window.__app.items.length > 0);

// screen position of an item's centre (top of the box), from the app's camera
const screenOf = (page, idx) => page.evaluate(i => {
  const { items, cam, gmap } = window.__app; const it = items[i];
  const v = gmap[it.id].position.clone(); v.y += it.h / 2; v.project(cam);
  const r = document.querySelector('#view canvas').getBoundingClientRect();
  return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
}, idx);

async function dragTouch(page, from, to) {
  const cdp = await page.context().newCDPSession(page);
  const pt = p => [{ x: p.x, y: p.y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from) });
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt({ x: from.x + (to.x - from.x) * i / 10, y: from.y + (to.y - from.y) * i / 10 }) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function dragMouse(page, from, to) {
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 }); await page.mouse.up();
}

async function flow(browser, url, name, ctxOpts, touch) {
  console.log(`\n[${name}]`);
  const errors = [];
  const ctx = await browser.newContext({ ...ctxOpts, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage(); watchConsole(page, errors);
  await page.goto(url); await ready(page); await page.waitForTimeout(800);
  const n0 = await page.evaluate(() => window.__app.items.length);
  check(n0 === 8, `apartment loads with its 8 fixed items (${n0})`);
  check(await page.evaluate(() => window.__app.items.every(i => i.k)), 'fixed items are locked');
  await page.screenshot({ path: `${OUT}/${name}-1-loaded.png` });

  // IKEA tab: search, add
  await page.click('#tab-ikea');
  await page.fill('#qText', 'testsofa');
  check(await page.locator('#results li').count() === 1, 'search by name finds the product');
  await page.fill('#qText', '');
  await page.click('#qCats [data-c="bed"]');
  check(await page.locator('#results li').count() === 1, 'category filter works');
  await page.click('#qCats [data-c=""]');
  const link = page.locator('#results li').first().locator('a');
  check(await link.getAttribute('target') === '_blank', 'product link opens in a new tab');
  await page.locator('#results [data-add="t1"]').click();
  await page.waitForTimeout(400);
  const added = await page.evaluate(() => window.__app.items.at(-1));
  check(added.pid === 't1' && added.w === 200 && added.d === 90 && added.h === 80, 'IKEA sofa added with exact size');
  await page.screenshot({ path: `${OUT}/${name}-2-added.png` });

  // drag it
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('#vTop'); await page.waitForTimeout(700);
  const idx = n0, before = { x: added.x, y: added.y };
  const from = await screenOf(page, idx), to = { x: from.x - 60, y: from.y - 40 };
  if (touch) await dragTouch(page, from, to); else await dragMouse(page, from, to);
  await page.waitForTimeout(300);
  const after = await page.evaluate(i => { const it = window.__app.items[i]; return { x: it.x, y: it.y }; }, idx);
  check(Math.abs(after.x - before.x) > 15 && Math.abs(after.y - before.y) > 10, `dragging moves the sofa (${before.x},${before.y} → ${after.x},${after.y})`);
  await page.screenshot({ path: `${OUT}/${name}-3-dragged.png` });

  // costs + share
  await page.click('#tab-share');
  check((await page.textContent('#costTotal')).includes('1,000'), 'cost summary shows the sofa price');
  check(await page.locator('#shop a').count() === 1, 'shopping list has a product link');
  await page.click('#bShare'); await page.waitForTimeout(300);
  const shareUrl = await page.inputValue('#shareUrl');
  check(/#s=/.test(shareUrl), 'share button makes a link with the arrangement after #');
  const mine = await page.evaluate(() => JSON.stringify(window.__app.items.map(({ id, ...o }) => o)));
  await page.screenshot({ path: `${OUT}/${name}-4-share.png`, fullPage: !touch });

  // open the link somewhere else
  const ctx2 = await browser.newContext(ctxOpts);
  const p2 = await ctx2.newPage(); watchConsole(p2, errors);
  await p2.goto(shareUrl); await ready(p2); await p2.waitForTimeout(500);
  const theirs = await p2.evaluate(() => JSON.stringify(window.__app.items.map(({ id, ...o }) => o)));
  check(theirs === mine, 'shared link shows exactly the same arrangement');
  check(await p2.isVisible('#sharedBar'), 'shared link asks whether to keep it');
  await p2.screenshot({ path: `${OUT}/${name}-5-opened-share.png` });
  await p2.click('#bDrop');
  check(await p2.evaluate(() => window.__app.items.length === 8 && !location.hash), 'cancel goes back to own arrangement');
  await p2.goto(shareUrl); await ready(p2);
  await p2.click('#bKeep'); await p2.waitForTimeout(200);
  await p2.reload(); await ready(p2);
  check(await p2.evaluate(() => window.__app.items.some(i => i.pid === 't1')), 'keep saves it on the new device');
  await ctx2.close();

  // offline (service worker)
  await page.goto(url); await ready(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(500);
  await ctx.setOffline(true);
  const errCount = errors.length;
  await page.reload(); await ready(page);
  check(await page.evaluate(() => window.__app.items.some(i => i.pid === 't1')), 'works offline after the first visit');
  errors.splice(errCount); // offline reload may log failed network requests; not an app error
  await ctx.setOffline(false);
  await ctx.close();
  check(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
}

(async () => {
  console.log('Building test copy with the fixture catalog…');
  execSync('npx vite build', { cwd: ROOT, stdio: 'ignore', env: { ...process.env, CATALOG_FILE: './tests/fixture-catalog.json', OUT_DIR: 'dist-test' } });
  console.log('Building the real app…');
  execSync('npm run build', { cwd: ROOT, stdio: 'ignore' });
  const test = await serve(path.join(ROOT, 'dist-test'));
  const real = await serve(path.join(ROOT, 'dist'));
  const browser = await chromium.launch();
  const iphone = { ...devices['iPhone 13'] }; delete iphone.defaultBrowserType;

  await flow(browser, test.url, 'desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, false);
  await flow(browser, test.url, 'iphone', iphone, true);

  console.log('\n[real build, iPhone]');
  const errors = [];
  const ctx = await browser.newContext(iphone); const page = await ctx.newPage(); watchConsole(page, errors);
  await page.goto(real.url); await ready(page);
  await page.click('#tab-ikea');
  const total = await page.locator('#results li:not(.moreRow)').count();
  check(total === 30 && await page.isVisible('#bMore'), `real catalog shows the first 30 products and a "show more" button (${await page.textContent('#qCount')})`);
  await page.fill('#qText', 'kallax');
  const kallax = await page.locator('#results li:not(.moreRow)').count();
  check(kallax > 0, `search finds KALLAX products (${kallax})`);
  await page.screenshot({ path: `${OUT}/real-iphone-catalog.png`, fullPage: true });
  await page.locator('#results [data-add]').first().click(); await page.waitForTimeout(300);
  const k = await page.evaluate(() => window.__app.items.at(-1));
  check(/KALLAX/.test(k.n) && k.u.includes('ikea.com/il/he/p/') && k.p > 0, `real product added: ${k.n} ${k.w}×${k.d}×${k.h} ₪${k.p}`);
  await page.fill('#qText', '');
  await page.fill('#iU', 'https://www.ikea.com/il/he/p/example-product-00000000/');
  await page.fill('#iN', 'מוצר בדיקה'); await page.fill('#iW', '100'); await page.fill('#iD', '50'); await page.fill('#iH', '75'); await page.fill('#iP', '199');
  await page.click('#addIkea button[type=submit]'); await page.waitForTimeout(300);
  check(await page.evaluate(() => window.__app.items.at(-1).p === 199), 'product by link can be added');
  check((await page.textContent('#disc')).includes('האפליקציה לא קשורה לאיקאה'), 'disclaimer is shown');
  const small = await page.$$eval('button, .chip, .tab, input:not([type=hidden]), select, summary, #results a, #shop a', els =>
    els.filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.id || e.className || e.tagName));
  check(small.length === 0, 'all controls at least 44px tall' + (small.length ? ': ' + small.join(', ') : ''));
  await page.screenshot({ path: `${OUT}/real-iphone-ikea-tab.png`, fullPage: true });
  check(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();

  await browser.close(); test.srv.close(); real.srv.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
