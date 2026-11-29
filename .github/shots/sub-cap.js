// Temporary diagnosis helper (removed before review).
// For every inner hero subtitle, try max-width caps in em at tablet widths and count lines
// in Source Sans 3 and in its fallback face. Usage: node .github/shots/sub-cap.js <siteDir> <outFile>
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('playwright');
const [siteDir, outFile] = process.argv.slice(2, 4).map((v) => path.resolve(v));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const PAGES = ['/about', '/contact', '/portfolio', '/services', '/services/artificial-turf', '/services/desert-landscaping', '/services/fire-features', '/services/hardscaping', '/services/irrigation', '/services/landscape-design', '/services/outdoor-kitchens', '/services/outdoor-lighting', '/services/pergola-shade'];
const WIDTHS = process.env.WIDTHS ? process.env.WIDTHS.split(',').map(Number) : [390, 701, 768, 834, 1000, 1440];
const CAPS = [null]; if (process.env.CAPS) { const [a, b, s] = process.env.CAPS.split(',').map(Number); for (let c = a; c <= b + 1e-9; c += s) CAPS.push(+c.toFixed(3)); } else { for (let c = 150; c <= 206; c += 1) CAPS.push(c / 10); }
function serve(root) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]); let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (!f) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => server.listen(0, () => r(server)));
}
(async () => {
  const server = await serve(siteDir); const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ args: process.env.HINTING_NONE ? ['--font-render-hinting=none'] : [] });
  const out = {};
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 } });
    const page = await ctx.newPage();
    for (const p of PAGES) {
      await page.goto(base + p, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300);
      out[w + ' ' + p] = await page.evaluate((caps) => {
        const el = document.querySelector('.inner-hero__sub'); if (!el) return null;
        const cs = getComputedStyle(el); const lh = parseFloat(cs.lineHeight);
        const fb = cs.fontFamily.split(',').map((s) => s.trim()).find((s) => /Fallback/.test(s));
        const col = el.parentElement.getBoundingClientRect().width;
        const res = { fontSize: cs.fontSize, boxWidth: +el.getBoundingClientRect().width.toFixed(1), parentWidth: +col.toFixed(1), caps: {} };
        for (const cap of caps) {
          el.style.maxWidth = cap === null ? '' : cap + 'em';
          el.style.fontFamily = ''; const web = Math.round(el.getBoundingClientRect().height / lh);
          el.style.fontFamily = fb; const fall = Math.round(el.getBoundingClientRect().height / lh);
          res.caps[cap === null ? 'current' : cap] = [web, fall, +el.getBoundingClientRect().width.toFixed(1)];
        }
        el.style.maxWidth = ''; el.style.fontFamily = '';
        return res;
      }, CAPS);
    }
    await ctx.close();
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(out) + '\n');
  await browser.close(); server.close();
})();
