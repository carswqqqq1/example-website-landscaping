// Temporary diagnosis helper (removed before review).
// For each page and width, lay the page out with the web fonts blocked (fallback faces only)
// and again with them loaded, and list every visible text element whose height or line count
// changes. Also compares text widths of the web fonts and their fallback faces.
// Usage: node .github/shots/font-probe.js <siteDir> <outFile>
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('playwright');

const [siteDir, outFile] = process.argv.slice(2, 4).map((v) => path.resolve(v));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const PAGES = ['/', '/about', '/services', '/portfolio', '/contact', '/process', '/reviews', '/faq',
  '/services/landscape-design', '/services/hardscaping', '/services/outdoor-kitchens', '/services/fire-features',
  '/services/desert-landscaping', '/services/artificial-turf', '/services/outdoor-lighting', '/services/pergola-shade', '/services/irrigation'];
const VIEWPORTS = [{ name: '390', width: 390, height: 844 }, { name: '768', width: 768, height: 1024 }, { name: '1440', width: 1440, height: 900 }];

function serve(root) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) {
      const full = path.join(root, c);
      if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; }
    }
    if (!f) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => server.listen(0, () => r(server)));
}

const BREAKS = () => {
  const out = {};
  document.querySelectorAll('h1, .inner-hero__sub, .hero__sub').forEach((el, n) => {
    const words = []; const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node; while ((node = walker.nextNode())) {
      const re = /\S+/g; let m;
      while ((m = re.exec(node.data))) { const r = document.createRange(); r.setStart(node, m.index); r.setEnd(node, m.index + m[0].length); const b = r.getBoundingClientRect(); words.push({ w: m[0], top: Math.round(b.top), width: b.width }); }
    }
    const lines = []; let cur = null;
    for (const w of words) { if (!cur || Math.abs(w.top - cur.top) > 4) { cur = { top: w.top, text: [], width: 0 }; lines.push(cur); } cur.text.push(w.w); cur.width += w.width; }
    out[n + ' ' + el.tagName + ' ' + Math.round(el.getBoundingClientRect().width)] = lines.map((l) => l.text.join(' ') + ' [' + Math.round(l.width) + ']');
  });
  return out;
};

const COLLECT = () => {
  const out = {};
  const sel = 'h1,h2,h3,h4,p,li,a,button,span,label,strong,figcaption,blockquote';
  const limit = window.innerHeight * 1.6;
  let i = 0;
  document.querySelectorAll(sel).forEach((el) => {
    const r = el.getBoundingClientRect();
    if (!r.height || r.top > limit || r.bottom < 0) return;
    if (!el.textContent.trim()) return;
    if ([...el.children].some((c) => /^(H1|H2|H3|H4|P|LI|DIV|UL)$/.test(c.tagName))) return;
    const cs = getComputedStyle(el);
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
    const key = (i++) + ' ' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/)[0] : '');
    out[key] = { top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width), lines: Math.round(r.height / lh), font: cs.fontFamily.split(',')[0] + ' ' + cs.fontWeight + ' ' + cs.fontSize, text: el.textContent.trim().slice(0, 70) };
  });
  return out;
};

const WIDTHS = () => {
  const samples = [...document.querySelectorAll('h1,h2,h3')].map((e) => e.textContent.trim()).filter(Boolean);
  const body = [...document.querySelectorAll('p,li')].map((e) => e.textContent.trim()).filter(Boolean).slice(0, 40);
  const c = document.createElement('canvas').getContext('2d');
  const w = (font, t) => { c.font = font; return c.measureText(t).width; };
  const res = {};
  for (const [label, weight, list, web, fb] of [
    ['head 500', 500, samples, "'Alegreya'", "'Alegreya Fallback'"],
    ['head 600', 600, samples, "'Alegreya'", "'Alegreya Fallback'"],
    ['body 400', 400, body, "'Source Sans 3'", "'Source Sans 3 Fallback'"],
    ['body 600', 600, body, "'Source Sans 3'", "'Source Sans 3 Fallback'"]
  ]) {
    res[label] = list.map((t) => ({ t: t.slice(0, 60), ratio: +(w(weight + ' 100px ' + fb, t) / w(weight + ' 100px ' + web, t)).toFixed(4) }));
  }
  return res;
};

const FACE = (family, weight, src, adj, asc, desc) => `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};src:${src};size-adjust:${adj}%;ascent-override:${asc}%;descent-override:${desc}%;line-gap-override:0%}`;
const SERIF = "local('Times New Roman'), local('TimesNewRomanPSMT'), local('Liberation Serif')";
const SERIF_B = "local('Times New Roman Bold'), local('TimesNewRomanPS-BoldMT'), local('Liberation Serif Bold')";
const SANS = "local('Arial'), local('ArialMT'), local('Liberation Sans')";
const SANS_B = "local('Arial Bold'), local('Arial-BoldMT'), local('Liberation Sans Bold')";
// Each candidate is a complete copy of both fallback families under new names, with one value changed,
// switched in through the --font-head / --font-body variables (fresh names, so no stale face is reused).
const headFaces = (fam, a400, a500) => FACE(fam, 400, SERIF, a400, 101.03, 34.05) + FACE(fam, 500, SERIF, a500, 99.99, 33.71) + FACE(fam, '600 800', SERIF_B, 84.44, 105.41, 35.53);
const bodyFaces = (fam, a400) => FACE(fam, '300 400', SANS, a400, 108.89, 42.7) + FACE(fam, 500, SANS, 94.76, 107.64, 42.21) + FACE(fam, 600, SANS_B, 89.37, 114.14, 44.76) + FACE(fam, '700 800', SANS_B, 92.01, 110.86, 43.47);
const CANDIDATES = [];
let n = 0;
for (const adj of [84.0, 84.5, 85.0, 85.5, 86.0, 86.5, 87.0, 87.5, 88.0, 89.01]) { n++; CANDIDATES.push({ name: 'head500 ' + adj, css: headFaces('PH' + n, 88.1, adj) + bodyFaces('PB' + n, 93.67), head: 'PH' + n, body: 'PB' + n, score: {} }); }
for (const adj of [93.0, 93.67, 94.25, 94.75, 95.25, 95.75]) { n++; CANDIDATES.push({ name: 'body400 ' + adj, css: headFaces('PH' + n, 88.1, 89.01) + bodyFaces('PB' + n, adj), head: 'PH' + n, body: 'PB' + n, score: {} }); }

(async () => {
  const server = await serve(siteDir);
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  const report = { pages: {}, widths: {} };
  for (const pagePath of PAGES) {
    report.pages[pagePath] = {};
    for (const vp of VIEWPORTS) {
      const layouts = {};
      for (const fonts of ['fallback', 'web']) {
        const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
        await ctx.addInitScript(() => { try { sessionStorage.setItem('splashShown', '1'); localStorage.setItem('cookieConsent', 'declined'); } catch (e) {} });
        const page = await ctx.newPage();
        if (fonts === 'fallback') await page.route('**/*.woff2', (r) => r.abort());
        await page.goto(base + pagePath, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(1200);
        layouts[fonts] = await page.evaluate(COLLECT);
        if (/landscape-design|irrigation|pergola/.test(pagePath) && vp.name === '390') { report.breaks = report.breaks || {}; report.breaks[pagePath + ' ' + fonts] = await page.evaluate(BREAKS); }
        if (/landscape-design/.test(pagePath) && vp.name === '390') {
          await page.addStyleTag({ content: '.inner-hero__heading{text-wrap:wrap !important}', }).then((h) => h.evaluate((e) => { e.id = '__nobal'; }));
          await page.waitForTimeout(50);
          report.breaks[pagePath + ' ' + fonts + ' nobalance'] = await page.evaluate(BREAKS);
          await page.evaluate(() => document.getElementById('__nobal').remove());
          report.faceCheck = report.faceCheck || {};
          report.faceCheck[fonts] = await page.evaluate(() => [...document.fonts].filter((f) => /Fallback/.test(f.family)).map((f) => f.family + ' ' + f.weight + ' ' + f.status));
        }
        if (fonts === 'web' && vp.name === '1440') report.widths[pagePath] = await page.evaluate(WIDTHS);
        if (fonts === 'fallback') {
          // Try other size-adjust values for the two fallback faces that carry most text.
          for (const cand of CANDIDATES) {
            await page.evaluate(async (c) => {
              let tag = document.getElementById('__probe_faces');
              if (!tag) { tag = document.createElement('style'); tag.id = '__probe_faces'; document.head.appendChild(tag); }
              tag.textContent = c.css;
              const root = document.documentElement.style;
              root.setProperty('--font-head', `'${c.head}', Georgia, serif`);
              root.setProperty('--font-body', `'${c.body}', system-ui, sans-serif`);
              await Promise.all(['400', '500', '600', '700'].flatMap((w) => [document.fonts.load(w + ' 20px "' + c.head + '"'), document.fonts.load(w + ' 20px "' + c.body + '"')]));
              await document.fonts.ready;
              await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            }, { css: cand.css, head: cand.head, body: cand.body });
            await page.waitForTimeout(60);
            const lay = await page.evaluate(COLLECT);
            if (/landscape-design|irrigation/.test(pagePath) && vp.name === '390') { report.breaks[pagePath + ' ' + cand.name] = await page.evaluate(BREAKS); }
            cand.score[pagePath + ' ' + vp.name] = { web: null, lay };
          }
          await page.evaluate(() => { const t = document.getElementById('__probe_faces'); if (t) t.remove(); document.documentElement.style.removeProperty('--font-head'); document.documentElement.style.removeProperty('--font-body'); });
        }
        await ctx.close();
      }
      for (const cand of CANDIDATES) {
        const entry = cand.score[pagePath + ' ' + vp.name];
        let mism = 0, dh = 0, dhView = 0; const which = [];
        for (const k of Object.keys(layouts.web)) {
          const a = entry.lay[k], b = layouts.web[k];
          if (!a) continue;
          if (a.lines !== b.lines) { mism++; if (b.top < vp.height) which.push(b.text.slice(0, 30) + ' ' + a.lines + '/' + b.lines + ' w' + a.w); }
          const d = Math.abs(a.h - b.h); dh += d; if (b.top < vp.height) dhView += d;
        }
        cand.score[pagePath + ' ' + vp.name] = { mism, dh, dhView, which };
      }
      const diffs = [];
      for (const k of Object.keys(layouts.web)) {
        const a = layouts.fallback[k], b = layouts.web[k];
        if (!a) { diffs.push({ k, missingInFallback: true, web: b }); continue; }
        if (a.h !== b.h || a.lines !== b.lines || Math.abs(a.top - b.top) > 1) diffs.push({ k, text: b.text, font: b.font, fallback: { top: a.top, h: a.h, lines: a.lines, w: a.w }, web: { top: b.top, h: b.h, lines: b.lines, w: b.w } });
      }
      report.pages[pagePath][vp.name] = diffs;
    }
  }
  report.candidates = CANDIDATES.map((c) => {
    const vals = Object.values(c.score);
    return { name: c.name, mism: vals.reduce((a, v) => a + v.mism, 0), dh: vals.reduce((a, v) => a + v.dh, 0), dhView: vals.reduce((a, v) => a + v.dhView, 0), perPage: c.score };
  });
  await browser.close();
  server.close();
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
  console.log('font probe written');
})();
