// Temporary (scratch branch only): viewport screenshots of PR 70's four pages, master vs PR 70.
//   node shots.js <beforeDir> <afterDir> <outDir>
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const [before, after, out] = process.argv.slice(2, 5).map((v) => path.resolve(v));
fs.mkdirSync(out, { recursive: true });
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
const PAGES = ['phoenix-landscaping', 'north-phoenix-outdoor-lighting', 'mesa-landscaping', 'phoenix-outdoor-kitchens'];
const WIDTHS = [[390, 844], [768, 1024], [1440, 900]];
(async () => {
  const sb = await serve(before); const sa = await serve(after);
  const browser = await chromium.launch();
  for (const [w, h] of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: w < 700, hasTouch: w < 700, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { try { localStorage.setItem('tg_cookie_consent', 'declined'); } catch (e) {} });
    for (const pg of PAGES) {
      for (const [tag, s] of (w === 1440 ? [['after', sa]] : [['before', sb], ['after', sa]])) {
        const p = await ctx.newPage();
        await p.goto('http://127.0.0.1:' + s.address().port + '/' + pg, { waitUntil: 'networkidle', timeout: 90000 });
        await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
        await p.addStyleTag({ content: '.cookie-banner,[data-cookie-banner],#cookie-banner{display:none!important}' });
        await p.screenshot({ path: path.join(out, `${pg}-${w}-${tag}.jpg`), type: 'jpeg', quality: 55 });
        await p.close();
      }
    }
    await ctx.close();
  }
  await browser.close(); sb.close(); sa.close();
})().catch((e) => { console.error(e); process.exit(1); });
