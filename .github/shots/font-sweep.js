// Temporary probe (removed before review): for each fallback face, try a range of size-adjust values
// and count text elements whose line count in the fallback differs from the web font.
//   node font-sweep.js <root> <outFile>   env PAGES WIDTHS HINTING_NONE
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]); const out = path.resolve(process.argv[3]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
const PAGES = process.env.PAGES.split(',');
const WIDTHS = (process.env.WIDTHS || '390,768,1440').split(',').map(Number);
// Current faces from fonts.css: family, weight, style match key, src, size, ascent, descent.
const FACES = {
  'Source Sans 3 400': { fam: 'Source Sans 3 Fallback', w: '400', src: "local('Arial'), local('ArialMT'), local('Liberation Sans')", size: 96, asc: 106.25, desc: 41.66, cands: [93, 93.67, 94, 94.5, 95, 95.5, 96, 96.5, 97, 97.5, 98] },
  'Source Sans 3 600': { fam: 'Source Sans 3 Fallback', w: '600', src: "local('Arial Bold'), local('Arial-BoldMT'), local('Liberation Sans Bold')", size: 89.37, asc: 114.14, desc: 44.76, cands: [88, 88.5, 89, 89.37, 90, 90.5, 91] },
  'Source Sans 3 500': { fam: 'Source Sans 3 Fallback', w: '500', src: "local('Arial'), local('ArialMT'), local('Liberation Sans')", size: 94.76, asc: 107.64, desc: 42.21, cands: [93.5, 94, 94.76, 95.5, 96] },
  'Alegreya 500': { fam: 'Alegreya Fallback', w: '500', src: "local('Times New Roman'), local('TimesNewRomanPSMT'), local('Liberation Serif')", size: 86, asc: 103.49, desc: 34.89, cands: [85, 86, 86.5, 87, 87.5, 88, 88.5, 89, 89.5, 90, 91] },
  'Alegreya 700': { fam: 'Alegreya Fallback', w: '600 800', src: "local('Times New Roman Bold'), local('TimesNewRomanPS-BoldMT'), local('Liberation Serif Bold')", size: 84.44, asc: 105.41, desc: 35.53, cands: [82, 82.5, 83, 83.5, 84, 84.44, 85, 85.5, 86, 87] }
};
function serve() {
  const s = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]); let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => s.listen(0, () => r(s)));
}
const collect = () => {
  const pathOf = (el) => { const parts = []; while (el && el !== document.body) { const i = [...el.parentNode.children].indexOf(el) + 1; parts.unshift(el.tagName.toLowerCase() + ':' + i); el = el.parentNode; } return parts.join('>'); };
  const o = {};
  for (const el of document.body.querySelectorAll('*')) {
    if (!el.getClientRects().length) continue;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const r = el.getBoundingClientRect(); const top = r.top + scrollY; if (top > 2600) continue;
    const cs = getComputedStyle(el); const lh = parseFloat(cs.lineHeight); if (!lh) continue;
    const fam = cs.fontFamily.split(',')[0].replace(/["']/g, ''); const wt = +cs.fontWeight;
    const face = fam === 'Alegreya' ? (wt >= 600 ? 'Alegreya 700' : wt >= 500 ? 'Alegreya 500' : 'Alegreya 400') : fam + ' ' + (wt >= 700 ? 700 : wt);
    o[pathOf(el)] = { l: Math.round(r.height / lh), top: Math.round(top), face, t: el.textContent.trim().slice(0, 40), fs: cs.fontSize };
  }
  return o;
};
(async () => {
  const s = await serve(); const base = 'http://127.0.0.1:' + s.address().port;
  const browser = await chromium.launch({ args: process.env.HINTING_NONE ? ['--font-render-hinting=none'] : [] });
  const tally = {}; for (const [k, f] of Object.entries(FACES)) { tally[k] = {}; for (const c of f.cands) tally[k][c] = { top: 0, all: 0, items: [] }; }
  for (const w of WIDTHS) {
    const ctxF = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
    await ctxF.route('**/*.woff2', (r) => r.abort());
    const ctxW = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
    const pf = await ctxF.newPage(); const pw = await ctxW.newPage();
    for (const p of PAGES) {
      try {
        await pw.goto(base + p, { waitUntil: 'networkidle' }); await pw.evaluate(() => document.fonts.ready); await pw.waitForTimeout(300);
        const web = await pw.evaluate(collect);
        await pf.goto(base + p, { waitUntil: 'networkidle' }); await pf.waitForTimeout(300);
        for (const [k, f] of Object.entries(FACES)) {
          for (const c of f.cands) {
            const css = `@font-face{font-family:'${f.fam}';font-style:normal;font-weight:${f.w};src:${f.src};size-adjust:${c}%;ascent-override:${(f.asc * f.size / c).toFixed(2)}%;descent-override:${(f.desc * f.size / c).toFixed(2)}%;line-gap-override:0%;}`;
            await pf.evaluate(async (css) => { let st = document.getElementById('__sweep'); if (!st) { st = document.createElement('style'); st.id = '__sweep'; document.head.appendChild(st); } st.textContent = css; await document.fonts.ready; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, css);
            const fb = await pf.evaluate(collect);
            for (const key of Object.keys(web)) {
              const a = fb[key]; const b = web[key];
              if (!a || b.face !== k || a.l === b.l) continue;
              const t = tally[k][c]; t.all += 1; if (b.top < 1100) { t.top += 1; t.items.push(`${w} ${p} ${b.fs} ${a.l}->${b.l} ${b.t}`); }
            }
          }
          await pf.evaluate(() => { const st = document.getElementById('__sweep'); if (st) st.textContent = ''; });
        }
      } catch (e) { console.error(p, w, e.message); }
    }
    await ctxF.close(); await ctxW.close();
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(tally, null, 1) + '\n');
  await browser.close(); s.close();
})().catch((e) => { console.error(e); process.exit(1); });
