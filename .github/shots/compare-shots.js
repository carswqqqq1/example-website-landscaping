// Temporary screenshot helper (removed before review). Usage:
//   node .github/shots/compare-shots.js <siteDir> <outDir>
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('playwright');

const [root, outDir] = process.argv.slice(2).map((v) => path.resolve(v));
fs.mkdirSync(outDir, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
function resolveFile(urlPath) {
  const p = decodeURIComponent(urlPath.split('?')[0]);
  for (const c of [p, p + '.html', path.join(p, 'index.html')]) {
    const f = path.join(root, c);
    if (f.startsWith(root) && fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  }
  return null;
}
const server = http.createServer((req, res) => {
  const f = resolveFile(req.url);
  if (!f) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});


const VIEWPORTS = [
  { name: '390', width: 390, height: 844, scale: 3, mobile: true },
  { name: '1440', width: 1440, height: 900, scale: 1, mobile: false }
];
const metrics = {};

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale, isMobile: vp.mobile, hasTouch: vp.mobile });
    await ctx.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    });
    const page = await ctx.newPage();
    const m = metrics[vp.name] = { errors: [] };
    page.on('pageerror', (e) => m.errors.push(e.message));
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    await page.evaluate(() => { const b = document.querySelector('.cookie-banner__decline'); if (b) b.click(); });
    const section = page.locator('#before-after');
    await section.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(outDir, `compare-${vp.name}.png`) });
    await section.screenshot({ path: path.join(outDir, `compare-${vp.name}-section.png`) });
    const frame = page.locator('[data-compare-frame]');
    const box = await frame.boundingBox();
    m.frame = Math.round(box.width) + 'x' + Math.round(box.height);
    m.sectionTop = Math.round(await page.evaluate(() => document.querySelector('#before-after').getBoundingClientRect().top + scrollY));
    m.overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    m.svgNatural = await page.evaluate(() => [...document.querySelectorAll('.compare__img')].map((i) => i.currentSrc.split('/').pop() + ' ' + i.naturalWidth + 'x' + i.naturalHeight + ' complete=' + i.complete));
    const val = () => page.evaluate(() => document.querySelector('[data-compare-range]').value + ' / ' + document.querySelector('[data-compare-range]').getAttribute('aria-valuetext'));
    if (vp.mobile) {
      const cdp = await ctx.newCDPSession(page);
      const y = box.y + box.height / 2;
      const pt = (x) => [{ x, y, id: 1 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(box.x + box.width * 0.5) });
      for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(box.x + box.width * (0.5 - i * 0.03)) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      m.afterTouchDragLeft = await val();
    } else {
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2, { steps: 8 });
      await page.mouse.up();
      m.afterMouseDragLeft = await val();
    }
    await page.waitForTimeout(200);
    await frame.screenshot({ path: path.join(outDir, `compare-${vp.name}-dragged.png`) });
    // Keyboard: tab focus onto the range, then Home, End and arrows.
    await page.evaluate(() => { document.querySelector('#compare-heading').setAttribute('tabindex', '-1'); document.querySelector('#compare-heading').focus(); });
    await page.keyboard.press('Tab');
    m.focused = await page.evaluate(() => document.activeElement && document.activeElement.className);
    m.focusOutline = await page.evaluate(() => getComputedStyle(document.querySelector('[data-compare-frame]')).outlineStyle + ' ' + getComputedStyle(document.querySelector('[data-compare-frame]')).outlineColor);
    await page.keyboard.press('Home'); m.home = await val();
    await page.keyboard.press('End'); m.end = await val();
    await page.keyboard.press('ArrowLeft'); m.arrowLeft = await val();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
    m.arrowLeftx7 = await val();
    await page.waitForTimeout(200);
    await frame.screenshot({ path: path.join(outDir, `compare-${vp.name}-keyboard.png`) });
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(400);
    m.cls = await page.evaluate(() => Math.round(window.__cls * 1000) / 1000);
    await ctx.close();
  }
  fs.writeFileSync(path.join(outDir, 'metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
