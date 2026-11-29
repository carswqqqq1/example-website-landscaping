// Temporary helper (removed before review): gallery screenshots, before and after.
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const [before, after, outDir] = process.argv.slice(2, 5).map((v) => path.resolve(v));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
function serve(root) {
  const s = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]); let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => s.listen(0, () => r(s)));
}
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  for (const [label, root] of [['before', before], ['after', after]]) {
    const s = await serve(root); const base = 'http://127.0.0.1:' + s.address().port;
    for (const w of [390, 768, 1440]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript(() => { try { localStorage.setItem('mw_cookie_consent', 'declined'); } catch (e) {} });
      const page = await ctx.newPage();
      await page.goto(base + '/services/artificial-turf', { waitUntil: 'networkidle' });
      await page.addStyleTag({ content: '.nav, #nav, .cookie-banner, [class*="cookie"] { display: none !important; } .reveal { opacity: 1 !important; transform: none !important; }' });
      const g = await page.$('.service-gallery');
      await g.scrollIntoViewIfNeeded(); await page.waitForTimeout(1500);
      await g.screenshot({ path: path.join(outDir, `turf-gallery-${label}-${w}.jpg`), type: 'jpeg', quality: 62, scale: 'css' });
      await ctx.close();
    }
    s.close();
  }
  await browser.close();
})();
