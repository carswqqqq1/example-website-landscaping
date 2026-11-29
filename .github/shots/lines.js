// Temporary probe (removed before review): line counts of chosen elements in the fallback faces
// (every .woff2 blocked) and the web fonts, across widths, with optional CSS overrides.
//   node lines.js <root> <outFile>   env HINTING_NONE=1
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]); const out = path.resolve(process.argv[3]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
const range = (a, b, s) => { const r = []; for (let x = a; x <= b; x += s) r.push(x); return r; };
const PHONE = [360, 375, 390, 414, 430, 480, 600, 700];
const CASES = [
  { page: '/services/landscape-design', sel: '#service-heading', widths: [...PHONE, 701, 768, 900, 1000, 1001, 1280, 1440, 1920],
    css: { cur: '', w74: '#service-heading{max-width:7.4em}', w75: '#service-heading{max-width:7.5em}', w76: '#service-heading{max-width:7.6em}', w78: '#service-heading{max-width:7.8em}', w80: '#service-heading{max-width:8em}' } },
  { page: '/faq', sel: '.page-grid--thirds .page-card__body p', widths: [...PHONE, ...range(701, 1001, 50), 1280, 1440, 1920], css: { cur: '' } },
  { page: '/paradise-valley-landscaping', sel: 'main > section:nth-of-type(2) .reveal > p', widths: [...PHONE, ...range(701, 1001, 10), 1280, 1440], css: { cur: '' } }
];
function serve() {
  const s = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]); let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => s.listen(0, () => r(s)));
}
const count = ([sel, css]) => {
  let st = document.getElementById('__probe'); if (!st) { st = document.createElement('style'); st.id = '__probe'; document.head.appendChild(st); }
  st.textContent = css;
  return [...document.querySelectorAll(sel)].map((el) => { const lh = parseFloat(getComputedStyle(el).lineHeight); const r = el.getBoundingClientRect(); return { lines: Math.round(r.height / lh), w: Math.round(r.width), text: el.textContent.trim().slice(0, 24) }; });
};
(async () => {
  const s = await serve(); const base = 'http://127.0.0.1:' + s.address().port;
  const browser = await chromium.launch({ args: process.env.HINTING_NONE ? ['--font-render-hinting=none'] : [] });
  const res = {};
  for (const c of CASES) {
    for (const w of c.widths) {
      const ctxF = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
      await ctxF.route('**/*.woff2', (r) => r.abort());
      const ctxW = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
      const pf = await ctxF.newPage(); const pw = await ctxW.newPage();
      await pf.goto(base + c.page, { waitUntil: 'networkidle' }); await pf.waitForTimeout(300);
      await pw.goto(base + c.page, { waitUntil: 'networkidle' }); await pw.evaluate(() => document.fonts.ready); await pw.waitForTimeout(300);
      for (const [label, css] of Object.entries(c.css)) {
        const a = await pf.evaluate(count, [c.sel, css]); const b = await pw.evaluate(count, [c.sel, css]);
        res[`${c.page} ${label} ${w}`] = a.map((x, i) => ({ text: x.text, w: x.w, F: x.lines, W: b[i] ? b[i].lines : null }));
      }
      await ctxF.close(); await ctxW.close();
    }
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(res, null, 1) + '\n');
  await browser.close(); s.close();
})().catch((e) => { console.error(e); process.exit(1); });
