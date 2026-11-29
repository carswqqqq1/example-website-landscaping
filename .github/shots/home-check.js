// Temporary homepage check (scratch branch only, never a PR).
//   node home-check.js <outDir> name=distDir [name=distDir ...]
// For each build and width: which font face draws sample text before the late weights arrive,
// total layout shift through the late font swap, and a screenshot of the photos under the hero.
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const OUT = path.resolve(process.argv[2]); fs.mkdirSync(OUT, { recursive: true });
const builds = process.argv.slice(3).map((s) => { const [n, d] = s.split('='); return { name: n, dir: path.resolve(d) }; });
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
const PRELOADED = /alegreya-latin-500\.woff2|source-sans-3-latin-400\.woff2/;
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
const SAMPLES = ['.nav__links a', '.hero h1', '.hero .btn', '.trust-strip strong', '.section-title', '.portfolio__tag', '.finished-photo__caption strong', '.service-item h3 a', '.btn--dark', 'footer h3, footer h4, .footer__heading', 'p'];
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
      await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'domcontentloaded' });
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
        await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'load' });
        await page.waitForTimeout(delay + 3000);
        r['cls' + delay] = await page.evaluate(() => ({ cls: +window.__cls.toFixed(5), shifts: window.__shifts.slice(0, 8), late: [...document.styleSheets].some((s) => /fonts-late/.test(s.href || '')), pending: document.querySelectorAll('img[data-srcset]').length, fontsLoaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight + ' ' + f.style) }));
        if (delay === 0 && (vp.name === '390' || vp.name === '1440')) {
          for (const sel of ['.finished-photo', '.portfolio__grid', '.services__photo']) {
            const el = await page.$(sel); if (!el) continue;
            await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(1500);
            await el.screenshot({ path: path.join(OUT, b.name + '-' + vp.name + '-' + sel.replace(/\W/g, '') + '.jpg'), type: 'jpeg', quality: 60 });
          }
          r.imgs = await page.evaluate(() => [...document.querySelectorAll('.finished-photo img, .portfolio__grid img, .services__photo img')].map((i) => [i.currentSrc.split('/').pop(), i.complete, i.naturalWidth, Math.round(i.getBoundingClientRect().height)]));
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
