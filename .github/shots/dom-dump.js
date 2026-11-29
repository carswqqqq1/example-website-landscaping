// Temporary probe (removed before review): outerHTML of the parts that move after load, with and
// without script.js, at 768.
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]); const out = path.resolve(process.argv[3]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.avif': 'image/avif', '.woff2': 'font/woff2', '.png': 'image/png' };
const JOBS = [['/project-planning-checklist', 'form[data-resource-gate-form]'], ['/thank-you', 'footer.footer']];
function serve(noscript) {
  const s = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]); let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (!f || (noscript && /script(\.min)?\.js$/.test(f))) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => s.listen(0, () => r(s)));
}
(async () => {
  const browser = await chromium.launch(); const res = {};
  for (const noscript of [true, false]) {
    const s = await serve(noscript); const base = 'http://127.0.0.1:' + s.address().port;
    for (const [p, sel] of JOBS) {
      const ctx = await browser.newContext({ viewport: { width: 768, height: 1024 } }); const pg = await ctx.newPage();
      await pg.goto(base + p, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
      res[p + (noscript ? ' noscript' : ' js')] = await pg.evaluate((sel) => { const el = document.querySelector(sel); return { html: el ? el.outerHTML : null, boxes: el ? [...el.querySelectorAll('*')].filter((e) => e.children.length < 40).slice(0, 400).map((e) => { const r = e.getBoundingClientRect(); return e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/)[0] : '') + ' ' + Math.round(r.top + scrollY) + ' h' + Math.round(r.height); }) : [] }; }, sel);
      await ctx.close();
    }
    s.close();
  }
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(res, null, 1) + '\n'); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
