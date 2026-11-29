// Temporary mobile Lighthouse probe for the homepage (scratch branch only, never a PR).
//   node lh.js <distDir> <outDir>
const fs = require('fs'); const path = require('path'); const http = require('http'); const zlib = require('zlib');
const ROOT = path.resolve(process.argv[2]); const OUT = path.resolve(process.argv[3]);
fs.mkdirSync(OUT, { recursive: true });
const SRC = path.resolve(process.argv[4] || '.');
const pages = fs.readdirSync(SRC).filter((f) => f.endsWith('.html')).map((f) => f === 'index.html' ? '/' : '/' + f.replace(/\.html$/, ''))
  .concat(fs.readdirSync(path.join(SRC, 'services')).filter((f) => f.endsWith('.html')).map((f) => '/services/' + f.replace(/\.html$/, '')));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const TEXT = new Set(['.html', '.css', '.js', '.json', '.svg', '.txt', '.xml', '.webmanifest']);
function find(p) {
  for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(ROOT, c); if (full.startsWith(ROOT) && fs.existsSync(full) && fs.statSync(full).isFile()) return full; }
  return null;
}
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
  if (p.startsWith('/api/')) { res.writeHead(204); return res.end(); }
  const f = p === '/favicon.ico' ? path.join(ROOT, 'img/favicon-32.png') : find(p);
  const h = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Cross-Origin-Opener-Policy': 'same-origin', 'X-Frame-Options': 'DENY' };
  if (!f) { const nf = path.join(ROOT, '404.html'); res.writeHead(404, { ...h, 'Content-Type': TYPES['.html'] }); return res.end(fs.existsSync(nf) ? fs.readFileSync(nf) : 'nf'); }
  const ext = path.extname(f);
  h['Content-Type'] = TYPES[ext] || 'application/octet-stream';
  if (p.startsWith('/fonts/')) h['Cache-Control'] = 'public, max-age=31536000, immutable';
  else if (p.startsWith('/img/') || /\.min\.(css|js)$/.test(p)) h['Cache-Control'] = 'public, max-age=604800';
  let body = fs.readFileSync(f);
  if (TEXT.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { body = zlib.gzipSync(body, { level: 9 }); h['Content-Encoding'] = 'gzip'; h.Vary = 'Accept-Encoding'; }
  res.writeHead(200, h); res.end(body);
});
(async () => {
  const { default: lighthouse } = await import('lighthouse');
  const chromeLauncher = await import('chrome-launcher');
  await new Promise((r) => server.listen(8080, '127.0.0.1', r));
  const base = 'http://127.0.0.1:8080';
  const only = process.env.LH_PAGES ? process.env.LH_PAGES.split(',') : pages;
  const runs = Number(process.env.LH_RUNS || 1);
  const report = {};
  if (process.env.LH_WARMUP) { const c = await chromeLauncher.launch({ chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu'] }); try { await lighthouse(base + '/', { port: c.port, output: 'json', logLevel: 'error' }); } catch (e) {} await c.kill(); }
  for (const p of only) {
    const res = [];
    for (let i = 0, tries = 0; i < runs; i++) {
      const chrome = await chromeLauncher.launch({ chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu'] });
      try {
        const cfg = process.env.LH_DESKTOP ? (await import('lighthouse/core/config/desktop-config.js')).default : undefined;
        const r = await lighthouse(base + p, { port: chrome.port, output: 'json', logLevel: 'error' }, cfg);
        const fs2 = r.lhr.audits['final-screenshot'];
        if (process.env.LH_SHOTS && fs2 && fs2.details && fs2.details.data) fs.writeFileSync(path.join(OUT, (process.env.LH_DESKTOP ? 'd' : 'm') + p.replace(/\//g, '_') + '.jpg'), Buffer.from(fs2.details.data.split(',')[1], 'base64'));
        const lhr = r.lhr; const cats = {};
        for (const [k, c] of Object.entries(lhr.categories)) cats[k] = c.score === null ? null : Math.round(c.score * 100);
        const fails = {};
        for (const [k, c] of Object.entries(lhr.categories)) {
          for (const ref of c.auditRefs) {
            const a = lhr.audits[ref.id];
            if (ref.weight > 0 && a.score !== null && a.score < 1) fails[ref.id] = { cat: k, score: a.score, w: ref.weight, dv: a.displayValue || '', items: ((a.details && a.details.items) || []).slice(0, 6).map((it) => { const o = {}; for (const kk of ['url', 'node', 'source', 'wastedBytes', 'totalBytes', 'wastedMs', 'label']) if (it[kk] != null) o[kk] = kk === 'node' ? (it[kk].snippet || '').slice(0, 160) + ' | ' + (it[kk].explanation || '').slice(0, 200) : (typeof it[kk] === 'object' ? JSON.stringify(it[kk]).slice(0, 160) : it[kk]); return o; }) };
          }
        }
        const m = {}; for (const id of ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index']) m[id] = lhr.audits[id].numericValue;
        const lcpEl = lhr.audits['largest-contentful-paint-element'];
        m.lcpEl = lcpEl && lcpEl.details && JSON.stringify(lcpEl.details).match(/"snippet":"(.*?)"/) ? JSON.stringify(lcpEl.details).match(/"snippet":"(.*?)"/)[1].slice(0, 160) : '';
        const diag = {};
        if (process.env.LH_DIAG) {
          diag.err = lhr.runtimeError || null;
          const le = lhr.audits['largest-contentful-paint-element'];
          diag.lcp = le && le.details ? JSON.stringify(le.details).slice(0, 2500) : '';
          const nr = lhr.audits['network-requests'];
          diag.req = ((nr && nr.details && nr.details.items) || []).filter((it) => /image|font|stylesheet|script|document/i.test(it.resourceType || '')).map((it) => [it.url.replace('http://127.0.0.1:8080', ''), it.resourceType, it.priority, Math.round(it.transferSize / 1024), Math.round(it.networkRequestTime), Math.round(it.networkEndTime)]);
          const rb = lhr.audits['render-blocking-insight'] || lhr.audits['render-blocking-resources'];
          diag.rb = rb && rb.details ? JSON.stringify(rb.details.items || []).slice(0, 1200) : '';
          diag.vp = lhr.configSettings && lhr.configSettings.screenEmulation;
          const mt = lhr.audits.metrics && lhr.audits.metrics.details && lhr.audits.metrics.details.items && lhr.audits.metrics.details.items[0];
          if (mt) diag.obs = { fcp: mt.observedFirstContentfulPaint, lcp: mt.observedLargestContentfulPaint, dcl: mt.observedDomContentLoaded, load: mt.observedLoad };
          const mt2 = lhr.audits['mainthread-work-breakdown']; diag.cpu = mt2 && mt2.numericValue;
          const lt = lhr.audits['long-tasks']; diag.lt = lt && lt.details ? (lt.details.items || []).slice(0, 12).map((it) => [String(it.url).replace('http://127.0.0.1:8080', '').slice(0, 50), Math.round(it.startTime), Math.round(it.duration)]) : [];
          diag.mwb = mt2 && mt2.details ? (mt2.details.items || []).map((it) => [it.group, Math.round(it.duration)]) : [];
          if (mt) diag.obs2 = { fp: mt.observedFirstPaint, si: mt.observedSpeedIndex, lastVisual: mt.observedLastVisualChange };
          const tti = lhr.audits.interactive; diag.tti = tti && tti.numericValue;
          const bt = lhr.audits['bootup-time']; diag.boot = bt && bt.details ? (bt.details.items || []).slice(0, 8).map((it) => [String(it.url).replace('http://127.0.0.1:8080', '').slice(0, 60), Math.round(it.total), Math.round(it.scripting)]) : [];
        }
        if (lhr.runtimeError && tries < 2) { tries++; i--; await chrome.kill(); continue; }
        res.push({ cats, fails, m, warn: lhr.runWarnings, diag, tries });
      } catch (e) { res.push({ error: String(e).slice(0, 300) }); }
      await chrome.kill();
    }
    report[p] = res;
    console.log(p, JSON.stringify(res.map((x) => x.cats || x.error)));
  }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  server.close();
})();
