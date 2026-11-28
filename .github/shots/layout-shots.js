// Temporary screenshot helper (removed before review). Usage:
//   node .github/shots/layout-shots.js <siteDir> <outDir>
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
  { name: '390', width: 390, height: 844, scale: 2, mobile: true },
  { name: '768', width: 768, height: 1024, scale: 1, mobile: false },
  { name: '900', width: 900, height: 1000, scale: 1, mobile: false },
  { name: '1000', width: 1000, height: 900, scale: 1, mobile: false },
  { name: '1440', width: 1440, height: 900, scale: 1, mobile: false }
];
const metrics = {};
async function settle(page) {
  await page.addStyleTag({ content: '.reveal{opacity:1!important;transform:none!important;transition:none!important}*{scroll-behavior:auto!important}.mobile-cta,.back-to-top,[aria-label="Scroll back to top"]{display:none!important}' });
  await page.waitForTimeout(400);
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
async function shoot(page, selector, file) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  await page.evaluate(() => Promise.all(Array.from(document.images).filter((i) => !i.complete).map((i) => new Promise((r) => { i.loading = 'eager'; i.onload = i.onerror = r; }))));
  await page.waitForTimeout(400);
  await el.screenshot({ path: path.join(outDir, file) });
  return el;
}

let base = '';
(async () => {
  await new Promise((r) => server.listen(0, r));
  base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale, isMobile: vp.mobile, hasTouch: vp.mobile });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { (metrics.errors = metrics.errors || []).push(vp.name + ': ' + e.message); });
    try {
      await page.goto(base + '/', { waitUntil: 'networkidle' });
      await settle(page);
      await shoot(page, '#portfolio .portfolio__grid--editorial', `home-example-work-${vp.name}.png`);
      const tiles = await page.$$eval('#portfolio .portfolio__grid--editorial .portfolio__item', (els) => els.filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return { tag: (e.querySelector('.portfolio__tag') || {}).textContent, w: Math.round(r.width), h: Math.round(r.height) }; }));
      const grid = await page.$eval('#portfolio .portfolio__grid--editorial', (g) => Math.round(g.getBoundingClientRect().width));
      await shoot(page, '#process', `home-how-it-works-${vp.name}.png`);
      const steps = await page.$eval('#process .process__steps', (s) => ({ width: Math.round(s.getBoundingClientRect().width), columns: getComputedStyle(s).gridTemplateColumns.split(' ').length }));
      metrics[`home-${vp.name}`] = { overflow: await overflow(page), gridWidth: grid, tiles, steps };
      await page.goto(base + '/services/hardscaping', { waitUntil: 'networkidle' });
      await settle(page);
      await shoot(page, '#service-proof', `service-badges-${vp.name}.png`);
      metrics[`service-${vp.name}`] = { overflow: await overflow(page), badges: await page.$$eval('#service-proof .service-proof__item', (els) => els.map((e) => e.textContent.trim())) };
    } catch (e) {
      (metrics.failures = metrics.failures || []).push(vp.name + ': ' + e.message);
      await page.screenshot({ path: path.join(outDir, `failure-${vp.name}.png`) }).catch(() => {});
    }
    await ctx.close();
  }
  await browser.close();
  server.close();
  fs.writeFileSync(path.join(outDir, 'metrics.json'), JSON.stringify(metrics, null, 2));
  console.log(JSON.stringify(metrics, null, 2));
})();
