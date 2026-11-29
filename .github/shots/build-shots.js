// Temporary screenshot helper (removed before review). Usage:
//   node .github/shots/build-shots.js <siteDir> <outDir>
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
      await ctx.addInitScript(() => {
        window.__cls = 0;
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
      });
      const page = await ctx.newPage();
      const key = vp.name + '-' + motion;
      const m = metrics[key] = { errors: [] };
      page.on('pageerror', (e) => m.errors.push(e.message));
      await page.goto(base + '/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      await page.evaluate(() => { const b = document.querySelector('.cookie-banner__decline'); if (b) b.click(); });
      m.live = await page.evaluate(() => document.querySelector('[data-build]').classList.contains('build--live'));
      m.overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      m.sectionHeight = await page.evaluate(() => Math.round(document.querySelector('#build-order').getBoundingClientRect().height));
      if (motion === 'no-preference') {
        m.stages = [];
        const snap = async (i, frac, file) => {
          await page.evaluate(([i, frac]) => {
            const step = document.querySelector('[data-build-step="' + i + '"]');
            scrollTo(0, scrollY + step.getBoundingClientRect().top - innerHeight * frac);
          }, [i, frac]);
          await page.waitForTimeout(1300);
          const st = await page.evaluate(() => {
            const stage = document.querySelector('.build__stage').getBoundingClientRect();
            const col = document.querySelector('.build__stage').parentElement.getBoundingClientRect();
            return {
              on: [...document.querySelectorAll('[data-build-layer].is-on')].map((l) => l.getAttribute('data-build-layer')).join(','),
              current: (document.querySelector('.build__step.is-current') || { getAttribute: () => null }).getAttribute('data-build-step'),
              textOpacity: [...document.querySelectorAll('.build__text')].map((t) => Number(getComputedStyle(t).opacity).toFixed(2)).join(','),
              visibleText: [...document.querySelectorAll('.build__text')].filter((t) => Number(getComputedStyle(t).opacity) > 0.01).map((t) => { const r = t.getBoundingClientRect(); return Math.round(r.top) + '..' + Math.round(r.bottom); }).join(' '),
              stage: Math.round(stage.left) + ',' + Math.round(stage.top) + ' ' + Math.round(stage.width) + 'x' + Math.round(stage.height),
              stageBottom: Math.round(stage.bottom)
            };
          });
          st.at = file;
          m.stages.push(st);
          await page.screenshot({ path: path.join(outDir, file) });
        };
        for (let i = 1; i <= 4; i++) await snap(i, vp.mobile ? 0.25 : 0.2, `build-${vp.name}-step${i}.png`);
        // Handover from step 2 to 3: just before and just after step 3 takes over.
        await snap(3, 0.9, `build-${vp.name}-handover-before.png`);
        await snap(3, 0.85, `build-${vp.name}-handover-after.png`);
      } else {
        await page.locator('#build-order').scrollIntoViewIfNeeded();
        await page.waitForTimeout(800);
        await page.locator('#build-order').screenshot({ path: path.join(outDir, `build-${vp.name}-reduced-motion.png`) });
      }
      m.layerLoads = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /build-\d/.test(e.name)).map((e) => e.name.split('/').pop() + ' ' + e.transferSize + 'B'));
      m.cls = await page.evaluate(() => Math.round(window.__cls * 1000) / 1000);
      await ctx.close();
    }
  }
  fs.writeFileSync(path.join(outDir, 'metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
