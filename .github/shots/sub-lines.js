// Temporary probe (removed before review): how many lines each inner hero subtitle takes above
// the tablet range, in the fallback face and in Source Sans 3, with and without one extra word.
//   node sub-lines.js <root> <outFile>   env HINTING_NONE=1
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]); const out = path.resolve(process.argv[3]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.avif': 'image/avif', '.woff2': 'font/woff2' };
const PAGES = ['/about', '/contact', '/portfolio', '/services', '/services/artificial-turf', '/services/desert-landscaping', '/services/fire-features', '/services/hardscaping', '/services/irrigation', '/services/landscape-design', '/services/outdoor-kitchens', '/services/outdoor-lighting', '/services/pergola-shade'];
const WIDTHS = [390, 1001, 1024, 1100, 1180, 1255, 1280, 1366, 1415, 1440, 1600, 1920];
function addWord(body, file) {
  if (file.endsWith('.html')) return body.replace(/(<p class="inner-hero__sub"[^>]*>[^<]*?)\.<\/p>/, '$1 thoughtfully.</p>');
  if (/services-data(\.min)?\.js$/.test(file)) return body.replace(/(heroSubtext:\s*)(['"])((?:(?!\2).)*?)\.\2/g, '$1$2$3 thoughtfully.$2');
  return body;
}
function serve(extra) {
  const s = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]); let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    if (extra && /\.(html|js)$/.test(f)) return res.end(addWord(fs.readFileSync(f, 'utf8'), f));
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => s.listen(0, () => r(s)));
}
const probe = () => {
  const el = document.querySelector('.inner-hero__sub');
  const r = document.createRange(); r.selectNodeContents(el);
  const cs = getComputedStyle(el);
  return { lines: new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size, w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height * 10) / 10, fs: cs.fontSize, text: el.textContent.trim().slice(-30) };
};
(async () => {
  const browser = await chromium.launch({ args: process.env.HINTING_NONE ? ['--font-render-hinting=none'] : [] });
  const res = {};
  for (const extra of [false, true]) {
    const s = await serve(extra); const base = 'http://127.0.0.1:' + s.address().port;
    for (const w of WIDTHS) for (const face of ['fallback', 'web']) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
      if (face === 'fallback') await ctx.route('**/*.woff2', (r) => r.abort());
      const pg = await ctx.newPage();
      for (const p of PAGES) {
        await pg.goto(base + p, { waitUntil: 'networkidle' });
        if (face === 'web') await pg.evaluate(() => document.fonts.ready);
        await pg.waitForTimeout(150);
        res[[p, w, face, extra ? 'word' : 'plain'].join(' ')] = await pg.evaluate(probe);
      }
      await ctx.close();
    }
    s.close();
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(res, null, 1) + '\n');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
