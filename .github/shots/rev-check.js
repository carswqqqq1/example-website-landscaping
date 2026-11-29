// Temporary helper (removed before review): checks the pre-rendered reviews page behaves like the
// runtime one. Feed matching, JS off, Show next, and a feed that differs (falls back to rendering).
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]); const OUT = path.resolve(process.argv[3]);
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
const state = () => {
  const grid = document.getElementById('reviews-grid');
  const cards = [...grid.querySelectorAll('.review-card')];
  const btn = document.querySelector('.reviews-page__more');
  return { cards: cards.length, visible: cards.filter((c) => c.getClientRects().length).length, kept: grid.hasAttribute('data-review-signature'),
    paginations: document.querySelectorAll('[data-reviews-pagination]').length, status: (document.querySelector('.reviews-page__status') || {}).textContent || '',
    button: btn ? btn.textContent + (btn.disabled ? ' (disabled)' : '') : '', gridHeight: Math.round(grid.getBoundingClientRect().height) };
};
(async () => {
  const browser = await chromium.launch(); const s = await serve(); const base = 'http://127.0.0.1:' + s.address().port; const res = {};
  async function run(label, opts, after) {
    const ctx = await browser.newContext({ viewport: { width: opts.width || 768, height: 1000 }, javaScriptEnabled: opts.js !== false, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    if (opts.dropOne) await page.route('**/google-reviews.json*', async (route) => { const r = await route.fetch(); const d = await r.json(); d.reviews = d.reviews.slice(1); await route.fulfill({ response: r, json: d }); });
    if (opts.failFeed) await page.route('**/google-reviews.json*', (route) => route.abort());
    await page.goto(base + '/reviews', { waitUntil: 'networkidle' }); await page.waitForTimeout(1000);
    res[label] = opts.js === false ? 'js off' : await page.evaluate(state);
    if (opts.js === false) res[label] = await page.evaluate(() => { const c = [...document.querySelectorAll('#reviews-grid .review-card')]; const p = document.querySelector('[data-reviews-pagination]'); return { cards: c.length, visible: c.filter((x) => x.getClientRects().length).length, paginationShown: !!(p && p.getClientRects().length) }; });
    if (after) { await page.click('.reviews-page__more'); await page.waitForTimeout(300); res[label + ' after Show next'] = await page.evaluate(state); }
    await ctx.close();
  }
  await run('feed matches', {}, true);
  await run('feed fails', { failFeed: true }, true);
  await run('feed differs (7 reviews)', { dropOne: true }, true);
  await run('js off', { js: false });
  await run('feed matches at 390', { width: 390 }, true);
  await run('js off at 390', { js: false, width: 390 });
  s.close(); await browser.close();
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(res, null, 1) + '\n');
})().catch((e) => { console.error(e); process.exit(1); });
