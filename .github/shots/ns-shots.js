// Temporary helper (removed before review): the free consultation quote starter with JavaScript
// off and on, before and after. Counts visible fields and saves form screenshots.
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const [beforeDir, afterDir] = process.argv.slice(2, 4).map((v) => path.resolve(v));
const OUT = path.resolve(process.argv[4]); const SHOTS = path.resolve(process.argv[5]);
fs.mkdirSync(SHOTS, { recursive: true });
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
  const browser = await chromium.launch(); const res = {};
  for (const [label, root] of [['before', beforeDir], ['after', afterDir]]) {
    const s = await serve(root); const base = 'http://127.0.0.1:' + s.address().port;
    for (const js of [false, true]) {
      for (const w of [390, 1440]) {
        const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, javaScriptEnabled: js, reducedMotion: 'reduce' });
        const page = await ctx.newPage();
        await page.goto(base + '/free-consultation', { waitUntil: 'networkidle' });
        await page.waitForTimeout(800);
        const r = await page.evaluate(() => {
          const form = document.getElementById('quote-starter-form');
          const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
          const fields = [...form.querySelectorAll('[data-service-type-only]')];
          return { projectFieldsVisible: fields.filter(vis).length, projectFields: fields.length, formHeight: Math.round(form.getBoundingClientRect().height) };
        });
        res[`${label} js-${js ? 'on' : 'off'} ${w}`] = r;
        if (w === 390) { const form = await page.$('#quote-starter-form'); await form.screenshot({ path: path.join(SHOTS, `${label}-js-${js ? 'on' : 'off'}-390.jpg`), type: 'jpeg', quality: 55 }); }
        await ctx.close();
      }
    }
    s.close();
  }
  await browser.close();
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(res, null, 1) + '\n');
})().catch((e) => { console.error(e); process.exit(1); });
