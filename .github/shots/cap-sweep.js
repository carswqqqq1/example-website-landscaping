// Temporary probe (removed before review): line counts of the reviews hero intro paragraph in the
// fallback face and in Source Sans 3, at several max-widths and window widths.
//   node cap-sweep.js <root> <outFile>   env HINTING_NONE=1
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]); const out = path.resolve(process.argv[3]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.avif': 'image/avif', '.woff2': 'font/woff2' };
const SEL = '.page-hero .page-hero__inner > p:not(.page-hero__disclosure)';
const CAPS = []; for (let c = 600; c <= 960; c += 20) CAPS.push(c);
const WIDTHS = [390, 768, 1024, 1280, 1440, 1920];
function serve() {
  const s = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]); let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => s.listen(0, () => r(s)));
}
const probe = ([sel, caps]) => {
  const el = [...document.querySelectorAll(sel)].find((e) => /Read homeowner feedback/.test(e.textContent));
  const lh = parseFloat(getComputedStyle(el).lineHeight);
  const o = { natural: null, avail: el.parentElement.clientWidth, current: Math.round(el.getBoundingClientRect().height / lh), caps: {} };
  el.style.whiteSpace = 'nowrap'; el.style.maxWidth = 'none'; el.style.width = 'max-content';
  o.natural = Math.round(el.getBoundingClientRect().width * 10) / 10;
  el.style.whiteSpace = ''; el.style.width = '';
  for (const c of caps) { el.style.maxWidth = c + 'px'; o.caps[c] = Math.round(el.getBoundingClientRect().height / lh); }
  el.style.maxWidth = '';
  return o;
};
(async () => {
  const s = await serve(); const base = 'http://127.0.0.1:' + s.address().port;
  const browser = await chromium.launch({ args: process.env.HINTING_NONE ? ['--font-render-hinting=none'] : [] });
  const res = {};
  for (const w of WIDTHS) {
    for (const face of ['fallback', 'web']) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
      if (face === 'fallback') await ctx.route('**/*.woff2', (r) => r.abort());
      const pg = await ctx.newPage();
      await pg.goto(base + '/reviews', { waitUntil: 'networkidle' });
      if (face === 'web') await pg.evaluate(() => document.fonts.ready);
      await pg.waitForTimeout(300);
      res[w + ' ' + face] = await pg.evaluate(probe, [SEL, CAPS]);
      await ctx.close();
    }
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(res, null, 1) + '\n');
  await browser.close(); s.close();
})().catch((e) => { console.error(e); process.exit(1); });
