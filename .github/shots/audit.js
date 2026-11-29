// Temporary full site audit helper (scratch branch only, never a PR).
//   node audit.js <root> <outDir>
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const ROOT = path.resolve(process.argv[2]); const OUT = path.resolve(process.argv[3]);
fs.mkdirSync(OUT, { recursive: true });
const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).map((f) => f === 'index.html' ? '/' : '/' + f.replace(/\.html$/, ''))
  .concat(fs.readdirSync(path.join(ROOT, 'services')).filter((f) => f.endsWith('.html')).map((f) => '/services/' + f.replace(/\.html$/, '')));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.txt': 'text/plain', '.xml': 'application/xml' };
const missing = new Map();
function find(p) {
  for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(ROOT, c); if (full.startsWith(ROOT) && fs.existsSync(full) && fs.statSync(full).isFile()) return full; }
  return null;
}
function serve() {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
    if (p.startsWith('/api/')) { res.writeHead(204); return res.end(); }
    const f = find(p);
    if (!f) { missing.set(p, (missing.get(p) || 0) + 1); res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => server.listen(0, () => r(server)));
}
const PH = /lorem|ipsum|placeholder text|\bTODO\b|\bTBD\b|FIXME|\{\{|\}\}|undefined|NaN|\[object Object\]|null\b|your business|insert /i;
const SCAN = () => {
  const vis = (el) => { const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const out = { title: document.title, desc: (document.querySelector('meta[name=description]') || {}).content || '', h1: [...document.querySelectorAll('h1')].filter(vis).map((h) => h.textContent.trim().slice(0, 80)), links: [], noAlt: [], brokenImg: [], emptyLinks: [], text: '', overflow: [] };
  for (const a of document.querySelectorAll('a[href]')) {
    const h = a.getAttribute('href');
    out.links.push(h);
    const name = (a.innerText || a.getAttribute('aria-label') || a.getAttribute('title') || (a.querySelector('img[alt]') || {}).alt || '').trim();
    if (!name && vis(a)) out.emptyLinks.push(h);
  }
  for (const img of document.querySelectorAll('img')) {
    if (!img.hasAttribute('alt')) out.noAlt.push(img.currentSrc || img.src);
    else if (!img.alt.trim() && img.getAttribute('role') !== 'presentation' && img.getAttribute('aria-hidden') !== 'true' && !img.closest('[aria-hidden=true]')) out.noAlt.push('EMPTY ' + (img.currentSrc || img.src));
    if (img.complete && img.naturalWidth === 0 && (img.currentSrc || img.src)) out.brokenImg.push(img.currentSrc || img.src);
  }
  out.text = document.body.innerText;
  const vw = document.documentElement.clientWidth;
  out.scrollW = document.documentElement.scrollWidth; out.vw = vw;
  return out;
};
(async () => {
  const server = await serve(); const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  const report = { pages: {}, links: {}, external: {} };
  const allLinks = new Map();
  for (const [vw, vh, label] of [[390, 844, '390'], [1440, 900, '1440']]) {
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: vw === 390 ? 2 : 1, isMobile: vw === 390, hasTouch: vw === 390 });
    await ctx.addInitScript(() => { try { localStorage.setItem('tg_cookie_consent', 'accepted'); } catch (e) {} });
    for (const p of pages) {
      const page = await ctx.newPage();
      const r = { errors: [], failed: [], http: [] };
      page.on('pageerror', (e) => r.errors.push(String(e).slice(0, 200)));
      page.on('console', (m) => { if (m.type() === 'error') r.errors.push(m.text().slice(0, 200)); });
      page.on('requestfailed', (q) => { const u = q.url(); if (u.startsWith(base)) r.failed.push(u.replace(base, '')); });
      page.on('response', (s) => { const u = s.url(); if (u.startsWith(base) && s.status() >= 400) r.http.push(s.status() + ' ' + u.replace(base, '')); });
      try { await page.goto(base + p, { waitUntil: 'load', timeout: 30000 }); } catch (e) { r.errors.push('goto ' + e.message.slice(0, 100)); }
      await page.waitForTimeout(800);
      const H = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < H; y += vh) { await page.evaluate((yy) => window.scrollTo(0, yy), y); await page.waitForTimeout(120); }
      await page.waitForTimeout(500);
      const s = await page.evaluate(SCAN);
      const lines = s.text.split('\n').map((l) => l.trim()).filter(Boolean);
      s.placeholder = lines.filter((l) => PH.test(l)).slice(0, 10);
      delete s.text;
      for (const h of s.links) { if (!allLinks.has(h)) allLinks.set(h, new Set()); allLinks.get(h).add(p); }
      delete s.links;
      Object.assign(r, s);
      if (label === '1440' || p === '/') await page.screenshot({ path: path.join(OUT, `${label}${p === '/' ? '-home' : p.replace(/\//g, '-')}.jpg`), type: 'jpeg', quality: 45 });
      report.pages[label + ' ' + p] = r;
      await page.close();
    }
    await ctx.close();
  }
  // Link check: internal by file lookup, anchors by fetching the target page's ids, external by HTTP.
  const ids = {};
  for (const p of pages) { const f = find(p === '/' ? '/index' : p); ids[p] = new Set([...fs.readFileSync(f, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])); }
  for (const [h, from] of allLinks) {
    if (/^(mailto:|tel:|sms:|javascript:)/.test(h)) continue;
    if (/^https?:\/\//.test(h)) {
      if (/127\.0\.0\.1/.test(h)) continue;
      let st = 'ERR';
      try { const res = await fetch(h, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Mozilla/5.0 link-check' } }); st = res.status; } catch (e) { st = 'ERR ' + String(e.cause && e.cause.code || e.name); }
      report.external[h] = { status: st, from: [...from].slice(0, 5), count: from.size };
      continue;
    }
    const [pth, frag] = h.split('#');
    let ok = true; let target = null;
    if (pth) { const clean = pth.split('?')[0]; const resolved = clean.startsWith('/') ? clean : path.posix.join('/', clean); const f = resolved.startsWith('/api/') ? 'api' : find(resolved); ok = !!f; target = resolved.replace(/\.html$/, '') || '/'; if (target !== '/' && target.endsWith('/')) target = target.slice(0, -1); }
    let anchorOk = true;
    if (frag && ok) { const tp = target || null; const set = tp ? ids[tp === '/index' ? '/' : tp] : null; if (set) anchorOk = set.has(frag); else if (!tp) anchorOk = [...from].every((fp) => ids[fp] && ids[fp].has(frag)); }
    if (!ok || !anchorOk) report.links[h] = { ok, anchorOk, from: [...from].slice(0, 10), count: from.size };
  }
  report.missing = Object.fromEntries(missing);
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close(); server.close();
})();
