// Temporary probe (removed before review): tablet subtitle line counts per page,
// in the fallback face and the web font, for several width caps, with and without an extra word.
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]); const out = path.resolve(process.argv[3]);
const PAGES = ['/about', '/contact', '/portfolio', '/services', '/services/artificial-turf', '/services/desert-landscaping', '/services/fire-features', '/services/hardscaping', '/services/irrigation', '/services/landscape-design', '/services/outdoor-kitchens', '/services/outdoor-lighting', '/services/pergola-shade'];
const CAPS = ['15.34em', '16em', '16.5em', '17em', 'none'];
const WIDTHS = [701, 768, 900, 1000];
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
function serve() {
  const s = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]); let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => s.listen(0, () => r(s)));
}
(async () => {
  const s = await serve(); const base = 'http://127.0.0.1:' + s.address().port;
  const browser = await chromium.launch({ args: process.env.HINTING_NONE ? ['--font-render-hinting=none'] : [] });
  const res = {};
  for (const face of ['fallback', 'web']) {
    for (const w of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 1024 } });
      if (face === 'fallback') await ctx.route('**/*.woff2', (r) => r.abort());
      const page = await ctx.newPage();
      for (const p of PAGES) {
        await page.goto(base + p, { waitUntil: 'load' });
        if (face === 'web') await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(300);
        const r = await page.evaluate(({ CAPS }) => {
          const sub = document.querySelector('.inner-hero__sub'); if (!sub) return null;
          const st = document.createElement('style'); document.head.appendChild(st);
          const orig = sub.textContent; const extra = orig.replace(/\.\s*$/, ' thoughtfully.');
          const o = {};
          for (const cap of CAPS) {
            st.textContent = `.inner-hero__sub{max-width:${cap} !important;text-wrap:balance}`;
            for (const [k, t] of [['orig', orig], ['extra', extra]]) {
              sub.textContent = t;
              const cs = getComputedStyle(sub); const lh = parseFloat(cs.lineHeight); const h = sub.getBoundingClientRect().height;
              o[cap + ' ' + k] = { lines: Math.round(h / lh), w: Math.round(sub.getBoundingClientRect().width) };
            }
          }
          sub.textContent = orig; st.remove();
          return o;
        }, { CAPS });
        res[`${face} ${w} ${p}`] = r;
      }
      await ctx.close();
    }
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(res) + '\n');
  await browser.close(); s.close();
})().catch((e) => { console.error(e); process.exit(1); });
