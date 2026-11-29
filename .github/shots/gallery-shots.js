// Temporary: band and gallery screenshots for one page (removed before review).
const fs = require('fs'); const path = require('path'); const http = require('http'); const { chromium } = require('playwright');
const root = path.resolve('.'); const out = process.argv[2]; const PAGE = process.argv[3]; fs.mkdirSync(out, { recursive: true });
const T = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => { const p = decodeURIComponent(req.url.split('?')[0]); for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const f = path.join(root, c); if (f.startsWith(root) && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'Content-Type': T[path.extname(f)] || 'application/octet-stream' }); return fs.createReadStream(f).pipe(res); } } res.writeHead(404); res.end(); });
server.listen(0, async () => {
  const base = 'http://127.0.0.1:' + server.address().port; const browser = await chromium.launch(); const info = {};
  for (const [name, width, height] of [['390', 390, 844], ['768', 768, 1024], ['1440', 1440, 900]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }); const page = await ctx.newPage();
    await page.goto(base + PAGE, { waitUntil: 'networkidle' });
    await page.evaluate(() => { const b = document.querySelector('.cookie-banner, #cookie-banner, [data-cookie-banner]'); if (b) b.remove(); });
    for (const [label, sel] of [['band', '#service-photo-band'], ['gallery', '.service-gallery']]) {
      const el = await page.$(sel); if (!el) continue; await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(1200);
      await el.screenshot({ path: path.join(out, `turf-${label}-${name}.jpg`), type: 'jpeg', quality: 66 });
    }
    info[name] = await page.evaluate(() => [...document.querySelectorAll('.service-gallery img')].map((i) => i.currentSrc.split('/').pop()));
    await ctx.close();
  }
  fs.writeFileSync(path.join(out, 'gallery-srcs.json'), JSON.stringify(info, null, 1)); await browser.close(); server.close();
});
