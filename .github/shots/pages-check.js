// Temporary inner page check (scratch branch only, never a PR).
//   node pages-check.js <outDir> <pagePath> name=distDir [name=distDir ...]
// For each build and width: which font face draws sample text before the late weights arrive,
// total layout shift through the late font swap, and a screenshot of the photos under the hero.
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright'); const crypto = require('crypto');
const OUT = path.resolve(process.argv[2]); fs.mkdirSync(OUT, { recursive: true });
const PAGE = process.argv[3];
const builds = process.argv.slice(4).map((s) => { const [n, d] = s.split('='); return { name: n, dir: path.resolve(d) }; });
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
const PRELOADED = /alegreya-latin-500\.woff2|source-sans-3-latin-400\.woff2|source-sans-3-latin-600\.woff2/;
function serve(root, lateDelay) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (p.startsWith('/api/')) { res.writeHead(204); return res.end(); }
    if (!f) { res.writeHead(404); return res.end('nf'); }
    const send = () => { res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(res); };
    const late = (f.endsWith('.woff2') && !PRELOADED.test(f)) || /fonts-late/.test(f);
    if (lateDelay && late) setTimeout(send, lateDelay); else send();
  });
  return new Promise((r) => server.listen(0, () => r(server)));
}
const VPS = [{ name: '390', width: 390, height: 844, scale: 2, mobile: true }, { name: '768', width: 768, height: 1024, scale: 1, mobile: false }, { name: '1440', width: 1440, height: 900, scale: 1, mobile: false }];
const SAMPLES = ['.nav__links a', 'h1', '.btn', '.section-title', 'h2', 'h3', 'strong', 'figcaption', 'em, i', 'footer h3, footer h4, .footer__heading', 'p'];
const SHOT = { '/portfolio': '.pf-item', '/services': '.hub-card', '/about': '.about-band' }[PAGE] || '#service-photo-band';
const HELD = { '/portfolio': '#pf-grid img', '/services': '.hub-group__cards img', '/about': '.about-story__photo img, .about-band img' }[PAGE] || '#service-photo-band img';
(async () => {
  const browser = await chromium.launch();
  const result = {};
  for (const b of builds) {
    result[b.name] = {};
    for (const vp of VPS) {
      const r = {};
      // 1. Faces in use while the late weights are held back for 4 s.
      let server = await serve(b.dir, 4000);
      let ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale, isMobile: vp.mobile, hasTouch: vp.mobile });
      await ctx.addInitScript(() => { try { sessionStorage.setItem('mw-splash', '1'); } catch (e) {} });
      let page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
      await page.goto('http://127.0.0.1:' + server.address().port + PAGE, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1500);
      const fontsAt = async () => {
        const out = {};
        const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
        for (const sel of SAMPLES) {
          const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel }).catch(() => ({ nodeId: 0 }));
          if (!nodeId) { out[sel] = 'none'; continue; }
          const w = await page.evaluate((s) => { const e = document.querySelector(s); const cs = getComputedStyle(e); return cs.fontWeight + ' ' + cs.fontStyle; }, sel);
          let fonts = [];
          try {
            const { nodeId: tn } = await cdp.send('DOM.querySelector', { nodeId, selector: '*' }).catch(() => ({ nodeId: 0 }));
            fonts = (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts;
            if (!fonts.length && tn) fonts = (await cdp.send('CSS.getPlatformFontsForNode', { nodeId: tn })).fonts;
          } catch (e) { fonts = [{ familyName: 'err ' + e.message.slice(0, 40) }]; }
          out[sel] = w + ' | ' + fonts.map((f) => f.familyName + (f.isCustomFont ? '*' : '') + ':' + f.glyphCount).join(', ');
        }
        return out;
      };
      r.early = await fontsAt();
      await page.waitForTimeout(5000);
      r.late = await fontsAt();
      await ctx.close(); server.close();
      // 2. Layout shift through the whole load, with the late weights arriving 1.5 s after the rest.
      for (const delay of [0, 1500]) {
        server = await serve(b.dir, delay);
        ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale, isMobile: vp.mobile, hasTouch: vp.mobile });
        await ctx.addInitScript(() => { window.__cls = 0; window.__shifts = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) { if (!e.hadRecentInput) { window.__cls += e.value; window.__shifts.push([Math.round(e.startTime), +e.value.toFixed(5), (e.sources || []).map((s) => s.node ? (s.node.className || s.node.nodeName || '').toString().slice(0, 40) : '').join(' / ')]); } } }).observe({ type: 'layout-shift', buffered: true }); try { sessionStorage.setItem('mw-splash', '1'); } catch (e) {} });
        page = await ctx.newPage();
        await page.goto('http://127.0.0.1:' + server.address().port + PAGE, { waitUntil: 'load' });
        await page.waitForTimeout(delay + 3000);
        r['cls' + delay] = await page.evaluate(() => ({ cls: +window.__cls.toFixed(5), shifts: window.__shifts.slice(0, 8), late: [...document.styleSheets].some((s) => /fonts-late/.test(s.href || '')), pending: document.querySelectorAll('img[data-srcset]').length, fontsLoaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight + ' ' + f.style) }));
        if (delay === 0) {
          await page.waitForTimeout(1500);
          r.hash = crypto.createHash('sha1').update(await page.screenshot({ fullPage: true })).digest('hex');
          const el = await page.$(SHOT);
          if (el) {
            await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(1500);
            if (vp.name !== '768') await el.screenshot({ path: path.join(OUT, b.name + '-' + vp.name + '.jpg'), type: 'jpeg', quality: 60 });
          }
          r.imgs = await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((i) => [i.currentSrc.split('/').pop().slice(0, 40), i.complete, i.naturalWidth, Math.round(i.getBoundingClientRect().height)]), HELD);
        }
        await ctx.close(); server.close();
      }
      result[b.name][vp.name] = r;
      console.log(b.name, vp.name, r.cls0 && r.cls0.cls, r.cls1500 && r.cls1500.cls);
    }
  }
  fs.writeFileSync(path.join(OUT, 'home-check.json'), JSON.stringify(result, null, 1));
  await browser.close();
})();
