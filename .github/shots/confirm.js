// Temporary probe (removed before review): is the after-load shift on the guide pages the
// conversion guide that script.js inserts? Loads each page at 768 on slow 4G with 4x CPU three ways:
// as shipped, with a marker that makes script.js skip the guide, and with script.js blocked.
//   node confirm.js <root> <outFile>   env PAGES=/a,/b
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]); const out = path.resolve(process.argv[3]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.avif': 'image/avif', '.woff2': 'font/woff2', '.png': 'image/png' };
const PAGES = (process.env.PAGES || '/outdoor-kitchen-planning-arizona').split(',');
function serve(variant) {
  const s = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]); let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (!f) { res.writeHead(404); return res.end(); }
    if (variant === 'noscript' && /script(\.min)?\.js$/.test(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    if (variant === 'marker' && f.endsWith('.html')) return res.end(fs.readFileSync(f, 'utf8').replace('<main id="main-content">', '<main id="main-content"><div data-page-conversion-guide hidden></div>'));
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => s.listen(0, () => r(s)));
}
const OBSERVER = () => { window.__s = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__s.push({ t: Math.round(e.startTime), v: +e.value.toFixed(4), src: (e.sources || []).map((x) => { const n = x.node; return (n && n.nodeType === 1 ? n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\s+/)[0] : '') : '?') + ' ' + Math.round(x.previousRect.y) + '->' + Math.round(x.currentRect.y); }) }); }).observe({ type: 'layout-shift', buffered: true }); };
(async () => {
  const browser = await chromium.launch(); const res = {};
  for (const variant of ['shipped', 'marker', 'noscript']) {
    const s = await serve(variant); const base = 'http://127.0.0.1:' + s.address().port;
    for (const p of PAGES) for (let i = 0; i < 3; i++) {
      const ctx = await browser.newContext({ viewport: { width: 768, height: 1024 } });
      await ctx.addInitScript(OBSERVER); const pg = await ctx.newPage();
      const cdp = await ctx.newCDPSession(pg);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await pg.goto(base + p, { waitUntil: 'load', timeout: 90000 }); await pg.waitForTimeout(9000);
      const shifts = await pg.evaluate(() => window.__s);
      const guide = await pg.evaluate(() => !!document.querySelector('section[data-page-conversion-guide]'));
      (res[p + ' ' + variant] = res[p + ' ' + variant] || []).push({ total: +shifts.reduce((a, b) => a + b.v, 0).toFixed(4), guideInserted: guide, shifts: shifts.filter((x) => x.v > 0.0005) });
      await ctx.close();
    }
    s.close();
  }
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(res, null, 1) + '\n'); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
