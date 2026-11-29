// Temporary 390px mobile pass helper (removed before review).
//   node mobile.js <root> <outDir>
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const ROOT = path.resolve(process.argv[2]); const OUT = path.resolve(process.argv[3]);
fs.mkdirSync(OUT, { recursive: true });
const PAGES = (process.env.PAGES || '/,/services,/contact,/cost-calculator,/scottsdale-landscaping').split(',');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const missing = [];
function serve(root) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) {
      const full = path.join(root, c);
      if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; }
    }
    if (!f) { missing.push(req.url); res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => server.listen(0, () => r(server)));
}
const CHECKS = () => {
  const vw = document.documentElement.clientWidth; const out = { vw, scrollW: document.documentElement.scrollWidth, overflow: [], tap: [], small: [], inputs: [], blurry: [], broken: [], clipped: [] };
  const vis = (el) => { const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const desc = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  const hiddenAnc = (el) => { for (let a = el; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (s.display === 'none' || s.visibility === 'hidden') return true; } return false; };
  const clippedBy = (el) => { for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) { const s = getComputedStyle(a); if (s.overflowX !== 'visible') { const r = a.getBoundingClientRect(); if (r.right <= vw + 1 && r.left >= -1) return true; } } return false; };
  const sy = window.scrollY;
  for (const el of document.querySelectorAll('body *')) {
    if (hiddenAnc(el) || !vis(el)) continue;
    const r = el.getBoundingClientRect();
    const pos = getComputedStyle(el).position;
    if ((r.right > vw + 1 || r.left < -1) && !clippedBy(el)) out.overflow.push({ el: desc(el), left: Math.round(r.left), right: Math.round(r.right), y: Math.round(r.top + sy), pos, text: (el.innerText || '').trim().slice(0, 60) });
    const s = getComputedStyle(el);
    if (el.matches('a,button,input,select,textarea,summary,[role=button],label[for]')) {
      const inText = el.tagName === 'A' && s.display === 'inline' && el.closest('p,li,td,dd,span.small');
      if (r.width < 44 || r.height < 44) out.tap.push({ el: desc(el), w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top + sy), inline: !!inText, text: (el.innerText || el.getAttribute('aria-label') || el.value || '').trim().slice(0, 50) });
    }
    if (el.matches('input,select,textarea') && parseFloat(s.fontSize) < 16) out.inputs.push({ el: desc(el), fs: s.fontSize, y: Math.round(r.top + sy) });
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (own && parseFloat(s.fontSize) < 12) out.small.push({ el: desc(el), fs: s.fontSize, y: Math.round(r.top + sy), text: el.textContent.trim().slice(0, 50) });
    if (own && el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(s.overflowX) && el.clientWidth > 0) out.clipped.push({ el: desc(el), sw: el.scrollWidth, cw: el.clientWidth, y: Math.round(r.top + sy), text: el.textContent.trim().slice(0, 50) });
    if (el.tagName === 'IMG') {
      if (el.complete && el.naturalWidth === 0) out.broken.push({ el: desc(el), src: el.currentSrc || el.src, y: Math.round(r.top + sy) });
      else if (el.naturalWidth && el.naturalWidth < r.width * devicePixelRatio * 0.75 && r.width > 60) out.blurry.push({ el: desc(el), src: (el.currentSrc || el.src).replace(location.origin, ''), natural: el.naturalWidth, shown: Math.round(r.width), y: Math.round(r.top + sy) });
    }
  }
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || hiddenAnc(el)) continue;
    const bg = getComputedStyle(el).backgroundImage; const r = el.getBoundingClientRect();
    if (bg && bg.startsWith('url(') && r.width > 100) out.bgs = (out.bgs || []).concat([{ el: desc(el), bg: bg.slice(0, 120), w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top + sy) }]);
  }
  out.height = document.documentElement.scrollHeight;
  return out;
};
(async () => {
  const server = await serve(ROOT); const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  const report = {};
  for (const p of PAGES) {
    const slug = p === '/' ? 'home' : p.slice(1);
    const r = report[p] = { errors: [], failed: [] };
    // First visit: cookie banner up.
    let ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    let page = await ctx.newPage();
    page.on('pageerror', (e) => r.errors.push(String(e).slice(0, 200)));
    page.on('console', (m) => { if (m.type() === 'error') r.errors.push(m.text().slice(0, 200)); });
    page.on('requestfailed', (q) => r.failed.push(q.url().replace(base, '')));
    await page.goto(base + p, { waitUntil: 'load' }); await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(OUT, slug + '-first.jpg'), type: 'jpeg', quality: 70 });
    r.firstBanner = await page.evaluate(() => { const b = document.querySelector('.cookie-banner'); if (!b) return null; const x = b.getBoundingClientRect(); return { top: Math.round(x.top), h: Math.round(x.height), shown: getComputedStyle(b).display !== 'none' && x.height > 0 }; });
    await ctx.close();
    // Returning visit: consent stored.
    ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await ctx.addInitScript(() => { try { localStorage.setItem('tg_cookie_consent', 'accepted'); } catch (e) {}
      window.__cls = 0; window.__shifts = [];
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { if (!e.hadRecentInput) { window.__cls += e.value; window.__shifts.push({ v: +e.value.toFixed(4), t: Math.round(e.startTime), src: (e.sources || []).map((x) => x.node ? (x.node.className || x.node.nodeName || '').toString().slice(0, 40) : '') }); } } }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {} });
    page = await ctx.newPage();
    page.on('pageerror', (e) => r.errors.push(String(e).slice(0, 200)));
    await page.goto(base + p, { waitUntil: 'load' }); await page.waitForTimeout(2500);
    r.clsLoad = await page.evaluate(() => +window.__cls.toFixed(4));
    const H = await page.evaluate(() => document.documentElement.scrollHeight);
    let k = 0;
    for (let y = 0; y < H; y += 700) {
      await page.evaluate((yy) => window.scrollTo(0, yy), y); await page.waitForTimeout(450);
      if (!process.env.SKIPV && y > 0 && k < 30) { await page.screenshot({ path: path.join(OUT, `${slug}-v${String(k).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 60 }); k++; }
    }
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(600);
    r.clsScroll = await page.evaluate(() => +window.__cls.toFixed(4));
    r.shifts = await page.evaluate(() => window.__shifts.slice(0, 20));
    r.checks = await page.evaluate(CHECKS);
    r.density = await page.evaluate(async () => { const out = []; for (const el of document.querySelectorAll('img')) { const r = el.getBoundingClientRect(); if (r.width < 60 || !el.currentSrc) continue; const im = new Image(); im.src = el.currentSrc; try { await im.decode(); } catch (e) { continue; } const fit = getComputedStyle(el).objectFit; const scale = fit === 'cover' ? Math.max(r.width / im.naturalWidth, r.height / im.naturalHeight) : r.width / im.naturalWidth; const d = 1 / scale; if (d < 1.9) out.push({ src: el.currentSrc.replace(location.origin, ''), file: im.naturalWidth + 'x' + im.naturalHeight, box: Math.round(r.width) + 'x' + Math.round(r.height), density: +d.toFixed(2) }); } return out; });
    const bf = page.locator('.build__frame').first(); if (await bf.count()) { await bf.scrollIntoViewIfNeeded(); await page.waitForTimeout(500); r.buildBox = await bf.evaluate((e) => { const x = e.getBoundingClientRect(); return Math.round(x.width) + 'x' + Math.round(x.height); }); }
    for (const [name, sel] of [['footer', '.footer__top'], ['meta', '.footer__meta'], ['areas', '.areas__chips'], ['consent', '.form-consent']]) {
      const loc = page.locator(sel).first();
      if (await loc.count()) { await loc.scrollIntoViewIfNeeded(); await page.waitForTimeout(400); await loc.screenshot({ path: path.join(OUT, `${slug}-el-${name}.jpg`), type: 'jpeg', quality: 75 }); }
    }
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(600);
    r.views = k;
    await page.screenshot({ path: path.join(OUT, slug + '-full.jpg'), type: 'jpeg', quality: 60, fullPage: true });
    // Menu open.
    const burger = await page.$('#nav-burger');
    if (burger) { await burger.click(); await page.waitForTimeout(700); await page.screenshot({ path: path.join(OUT, slug + '-menu.jpg'), type: 'jpeg', quality: 70 });
      const mc = page.locator('.nav__overlay-contact').first(); if (await mc.count()) await mc.screenshot({ path: path.join(OUT, slug + '-el-menu.jpg'), type: 'jpeg', quality: 75 }); }
    await ctx.close();
  }
  report.missing = [...new Set(missing)];
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close(); server.close();
})();
