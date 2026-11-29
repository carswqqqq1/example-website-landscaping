// Temporary visual QA (scratch branch only, never a PR).
//   node visual-qa.js <outDir> <pagePath> before=distDir after=distDir
// For 390 and 1440: a first-screen shot as a new visitor sees it (cookie banner up), a shot of the
// first screen before the late fonts arrive, and a full-page shot after everything has loaded.
// Then before/after pixel diffs, changed bands cropped side by side, and page facts.
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const { PNG } = require('pngjs'); const pixelmatch = require('pixelmatch'); const sharp = require('sharp');
const OUT = path.resolve(process.argv[2]); fs.mkdirSync(OUT, { recursive: true });
const PAGE = process.argv[3];
const builds = process.argv.slice(4).map((s) => { const [n, d] = s.split('='); return { name: n, dir: path.resolve(d) }; });
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.xml': 'application/xml', '.txt': 'text/plain' };
const PRELOADED = /alegreya-latin-500\.woff2|source-sans-3-latin-400\.woff2/;
function serve(root, lateDelay) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    if (p.startsWith('/api/')) { res.writeHead(204); return res.end(); }
    let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (!f) { res.writeHead(404); return res.end('nf'); }
    const send = () => { res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(res); };
    const late = (f.endsWith('.woff2') && !PRELOADED.test(f)) || /fonts-late/.test(f);
    if (lateDelay && late) setTimeout(send, lateDelay); else send();
  });
  return new Promise((r) => server.listen(0, () => r(server)));
}
const VPS = [{ name: '390', width: 390, height: 844, mobile: true }, { name: '1440', width: 1440, height: 900, mobile: false }];
async function context(browser, vp, consent) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile, reducedMotion: 'reduce' });
  await ctx.addInitScript((c) => { try { sessionStorage.setItem('mw-splash', '1'); if (c) { localStorage.setItem('tg_cookie_consent', 'declined'); } } catch (e) {} }, consent);
  return ctx;
}
async function settle(page) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 500) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(120); }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(600);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 4000); }))));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
}
async function facts(page) {
  return page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    return {
      height: document.documentElement.scrollHeight,
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      brokenImgs: [...document.images].filter((i) => vis(i) && (!i.complete || i.naturalWidth === 0)).map((i) => (i.getAttribute('src') || i.getAttribute('data-src') || '').split('/').pop()),
      pendingDataSrc: document.querySelectorAll('img[data-src]').length,
      imgs: [...document.images].filter(vis).map((i) => i.currentSrc.split('/').pop().split('?')[0] + '@' + Math.round(i.getBoundingClientRect().width) + 'x' + Math.round(i.getBoundingClientRect().height)),
      fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '') + ' ' + f.weight + ' ' + f.style).sort(),
      h1: (document.querySelector('h1') || {}).textContent ? document.querySelector('h1').textContent.trim().slice(0, 80) : '',
    };
  });
}
function pad(png, w, h) { const o = new PNG({ width: w, height: h }); o.data.fill(255); PNG.bitblt(png, o, 0, 0, Math.min(png.width, w), Math.min(png.height, h), 0, 0); return o; }
async function compare(a, b, key, vpw) {
  const A = PNG.sync.read(a), B = PNG.sync.read(b);
  const w = Math.max(A.width, B.width), h = Math.max(A.height, B.height);
  const PA = pad(A, w, h), PB = pad(B, w, h), D = new PNG({ width: w, height: h });
  const n = pixelmatch(PA.data, PB.data, D.data, w, h, { threshold: 0.12, includeAA: false, alpha: 0.25 });
  // Changed rows, grouped into bands (gaps under 60 px merge).
  const rows = []; for (let y = 0; y < h; y++) { let c = 0; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (D.data[i] === 255 && D.data[i + 1] === 0 && D.data[i + 2] === 0) c++; } rows.push(c); }
  const bands = []; let cur = null;
  rows.forEach((c, y) => { if (c > 2) { if (cur && y - cur.end < 60) { cur.end = y; cur.px += c; } else { cur = { start: y, end: y, px: c }; bands.push(cur); } } });
  const big = bands.filter((x) => x.px > 40).sort((x, y) => y.px - x.px).slice(0, 6).sort((x, y) => x.start - y.start);
  const crops = [];
  for (const [k, band] of big.entries()) {
    const top = Math.max(0, band.start - 50), bh = Math.min(h - top, band.end - band.start + 100, 1400);
    const colW = vpw === 1440 ? 720 : 390;
    const ca = await sharp(PNG.sync.write(PA)).extract({ left: 0, top, width: w, height: bh }).resize({ width: colW }).png().toBuffer();
    const cb = await sharp(PNG.sync.write(PB)).extract({ left: 0, top, width: w, height: bh }).resize({ width: colW }).png().toBuffer();
    const ch = Math.round(bh * colW / w);
    const file = key + '-band' + (k + 1) + '.jpg';
    await sharp({ create: { width: colW * 2 + 12, height: ch, channels: 3, background: '#ff00ff' } }).composite([{ input: ca, left: 0, top: 0 }, { input: cb, left: colW + 12, top: 0 }]).jpeg({ quality: 70 }).toFile(path.join(OUT, file));
    crops.push({ file, y: band.start, h: band.end - band.start, px: band.px });
  }
  // Whole page side by side, small: before | after | diff.
  const col = vpw === 1440 ? 360 : 260, sh = Math.round(h * col / w);
  const parts = await Promise.all([PA, PB, D].map((p) => sharp(PNG.sync.write(p)).resize({ width: col }).png().toBuffer()));
  await sharp({ create: { width: col * 3 + 16, height: sh, channels: 3, background: '#ff00ff' } }).composite(parts.map((p, i) => ({ input: p, left: i * (col + 8), top: 0 }))).jpeg({ quality: 62 }).toFile(path.join(OUT, key + '-page.jpg'));
  return { diffPx: n, diffPct: +(100 * n / (w * h)).toFixed(3), heights: [A.height, B.height], bands: bands.length, crops };
}
(async () => {
  const browser = await chromium.launch();
  const shots = {}; const result = { page: PAGE, builds: {}, diffs: {} };
  for (const b of builds) {
    result.builds[b.name] = {};
    for (const vp of VPS) {
      const r = { console: [] };
      // 1. First screen for a new visitor (no cookie choice yet), 2.5 s after load.
      let server = await serve(b.dir, 0);
      let ctx = await context(browser, vp, false); let page = await ctx.newPage();
      page.on('console', (m) => { if (m.type() === 'error') r.console.push(m.text().slice(0, 140)); });
      page.on('pageerror', (e) => r.console.push('pageerror ' + e.message.slice(0, 140)));
      await page.goto('http://127.0.0.1:' + server.address().port + PAGE, { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      shots[b.name + vp.name + 'first'] = await page.screenshot();
      await ctx.close(); server.close();
      // 2. First screen while the late font weights are held back 4 s (what shows before they swap in).
      server = await serve(b.dir, 4000);
      ctx = await context(browser, vp, true); page = await ctx.newPage();
      await page.goto('http://127.0.0.1:' + server.address().port + PAGE, { waitUntil: 'load' });
      await page.waitForTimeout(700);
      shots[b.name + vp.name + 'early'] = await page.screenshot();
      await ctx.close(); server.close();
      // 3. Full page after everything has loaded (two takes on the after build to show the noise floor).
      for (const take of (b.name === 'after' ? [1, 2] : [1])) {
        server = await serve(b.dir, 0);
        ctx = await context(browser, vp, true); page = await ctx.newPage();
        await page.goto('http://127.0.0.1:' + server.address().port + PAGE, { waitUntil: 'load' });
        await page.waitForTimeout(1500);
        await settle(page);
        if (take === 1) r.facts = await facts(page);
        shots[b.name + vp.name + 'full' + (take === 2 ? '2' : '')] = await page.screenshot({ fullPage: true });
        await ctx.close(); server.close();
      }
      result.builds[b.name][vp.name] = r;
      console.log(PAGE, b.name, vp.name, r.facts.height, r.facts.overflowX, r.facts.brokenImgs.length, r.console.length);
    }
  }
  const slug = PAGE === '/' ? 'home' : PAGE.replace(/^\//, '').replace(/\//g, '-');
  for (const vp of VPS) {
    for (const kind of ['first', 'early', 'full']) {
      const key = slug + '-' + vp.name + '-' + kind;
      result.diffs[vp.name + '-' + kind] = await compare(shots['before' + vp.name + kind], shots['after' + vp.name + kind], key, vp.width);
      if (kind !== 'full') {
        for (const b of ['before', 'after']) await sharp(shots[b + vp.name + kind]).resize({ width: vp.width === 1440 ? 720 : 390 }).jpeg({ quality: 70 }).toFile(path.join(OUT, key + '-' + b + '.jpg'));
      }
    }
    const A = PNG.sync.read(shots['after' + vp.name + 'full']), B = PNG.sync.read(shots['after' + vp.name + 'full2']);
    const w = Math.max(A.width, B.width), h = Math.max(A.height, B.height);
    result.diffs[vp.name + '-noise'] = { diffPx: pixelmatch(pad(A, w, h).data, pad(B, w, h).data, null, w, h, { threshold: 0.12, includeAA: false }), heights: [A.height, B.height] };
    for (const b of ['before', 'after']) await sharp(shots[b + vp.name + 'full']).resize({ width: vp.width === 1440 ? 720 : 390 }).jpeg({ quality: 60 }).toFile(path.join(OUT, slug + '-' + vp.name + '-full-' + b + '.jpg'));
  }
  fs.writeFileSync(path.join(OUT, slug + '.json'), JSON.stringify(result, null, 1));
  await browser.close();
})();
