// Temporary screenshot helper (removed before review). Usage:
//   node .github/shots/hero-shots.js <siteDir> <outDir>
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
  { name: '1440', width: 1440, height: 900, scale: 1, mobile: false }
];
const metrics = {};

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  for (const vp of VIEWPORTS) {
    for (const motion of ['no-preference', 'reduce']) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale, isMobile: vp.mobile, hasTouch: vp.mobile, reducedMotion: motion });
      const page = await ctx.newPage();
      const key = `${vp.name}-${motion}`;
      page.on('pageerror', (e) => { (metrics.errors = metrics.errors || []).push(key + ': ' + e.message); });
      await page.goto(base + '/', { waitUntil: 'networkidle' });
      await page.evaluate(() => document.querySelector('.hero__photo').decode().catch(() => {}));
      await page.waitForTimeout(1500);
      if (motion === 'no-preference') {
        await page.screenshot({ path: path.join(outDir, `hero-${vp.name}.png`) });
        await page.locator('#hero').screenshot({ path: path.join(outDir, `hero-${vp.name}-full.png`) });
        const cb = await page.locator('.hero__caption').boundingBox();
        if (cb) await page.screenshot({ path: path.join(outDir, `hero-${vp.name}-label.png`), clip: { x: Math.max(0, cb.x - 24), y: Math.max(0, cb.y - 24), width: Math.min(vp.width - Math.max(0, cb.x - 24), cb.width + 120), height: cb.height + 80 } });
      }
      metrics[key] = await page.evaluate(() => {
        const img = document.querySelector('.hero__photo');
        const content = document.querySelector('.hero__content');
        const r = img.getBoundingClientRect();
        const hero = document.querySelector('#hero').getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          photo: img.currentSrc.split('/').pop(),
          photoNatural: img.naturalWidth + 'x' + img.naturalHeight,
          photoBox: Math.round(r.width) + 'x' + Math.round(r.height),
          heroHeight: Math.round(hero.height),
          captionTop: Math.round(document.querySelector('.hero__caption').getBoundingClientRect().top),
          captionBottom: Math.round(document.querySelector('.hero__caption').getBoundingClientRect().bottom),
          photoRight: Math.round(r.right),
          photoLeft: Math.round(r.left),
          headingBox: (() => { const b = document.querySelector('.hero__heading').getBoundingClientRect(); return Math.round(b.left) + '..' + Math.round(b.right) + ' x ' + Math.round(b.top) + '..' + Math.round(b.bottom); })(),
          subBox: (() => { const b = document.querySelector('.hero__sub').getBoundingClientRect(); return Math.round(b.left) + '..' + Math.round(b.right) + ' x ' + Math.round(b.top) + '..' + Math.round(b.bottom); })(),
          ctaBox: (() => { const b = document.querySelector('.hero__actions .btn').getBoundingClientRect(); return Math.round(b.left) + '..' + Math.round(b.right) + ' x ' + Math.round(b.top) + '..' + Math.round(b.bottom); })(),
          contentWidth: Math.round(content.getBoundingClientRect().width),
          captionBg: getComputedStyle(document.querySelector('.hero__caption')).backgroundColor,
          captionColor: getComputedStyle(document.querySelector('.hero__caption')).color,
          viewportHeight: window.innerHeight,
          ctas: document.querySelectorAll('#hero .hero__actions a, #hero .hero__actions button').length,
          contentAnimation: getComputedStyle(content).animationName,
          contentOpacity: getComputedStyle(content).opacity,
          headingColor: getComputedStyle(document.querySelector('.hero__heading')).color,
          heroBg: getComputedStyle(document.querySelector('#hero')).backgroundColor,
          navLinkColor: (document.querySelector('.nav__link') && getComputedStyle(document.querySelector('.nav__link')).color) || null
        };
      });
      await ctx.close();
    }
  }
  fs.writeFileSync(path.join(outDir, 'metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
