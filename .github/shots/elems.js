// Temporary probe (removed before review): which text blocks change line count when the web fonts
// arrive. Three loads per page and width: fallback at master's sizes (F), fallback at PR 67's sizes (N),
// and the web fonts (W). Lists every h1-h4, p, li and a in the top 1600px whose line count differs.
// CASES env: JSON [{page, widths, sel?, css?:{label:css}}]. With sel, reports that selector only,
// for each css candidate.
//   node elems.js <root> <outFile>   env HINTING_NONE=1
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]); const out = path.resolve(process.argv[3]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
const NEW_FACES = `
@font-face{font-family:'Alegreya Fallback';font-style:normal;font-weight:500;src:local('Times New Roman'),local('TimesNewRomanPSMT'),local('Liberation Serif');size-adjust:89%;ascent-override:100%;descent-override:33.71%;line-gap-override:0%}
@font-face{font-family:'Alegreya Fallback';font-style:normal;font-weight:600 800;src:local('Times New Roman Bold'),local('TimesNewRomanPS-BoldMT'),local('Liberation Serif Bold');size-adjust:84%;ascent-override:105.96%;descent-override:35.72%;line-gap-override:0%}
@font-face{font-family:'Source Sans 3 Fallback';font-style:normal;font-weight:400;src:local('Arial'),local('ArialMT'),local('Liberation Sans');size-adjust:94%;ascent-override:108.51%;descent-override:42.55%;line-gap-override:0%}`;
const CASES = JSON.parse(process.env.CASES_FILE ? fs.readFileSync(process.env.CASES_FILE, 'utf8') : process.env.CASES);
function serve() {
  const s = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]); let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => s.listen(0, () => r(s)));
}
const collect = ([sel, css, faces]) => {
  let st = document.getElementById('__probe'); if (!st) { st = document.createElement('style'); st.id = '__probe'; document.head.appendChild(st); }
  st.textContent = (faces || '') + (css || '');
  document.body.offsetHeight;
  const els = sel ? [...document.querySelectorAll(sel)] : [...document.querySelectorAll('main h1, main h2, main h3, main h4, main p, main li, main a, main dt, main dd, header h1, header p, .page-hero h1, .page-hero p')];
  const seen = new Set();
  return els.filter((el) => { if (seen.has(el)) return false; seen.add(el); const r = el.getBoundingClientRect(); return r.height > 0 && r.top + scrollY < 1600; }).map((el) => {
    const cs = getComputedStyle(el); const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2; const r = el.getBoundingClientRect();
    const id = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '');
    return { id, top: Math.round(r.top + scrollY), h: Math.round(r.height), w: Math.round(r.width), lines: Math.round(r.height / lh), font: cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.maxWidth, text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 70) };
  });
};
(async () => {
  const s = await serve(); const base = 'http://127.0.0.1:' + s.address().port;
  const browser = await chromium.launch({ args: process.env.HINTING_NONE ? ['--font-render-hinting=none'] : [] });
  const res = {};
  for (const c of CASES) {
    for (const w of c.widths) {
      const ph = w < 700; const h = ph ? 844 : (w < 1000 ? 1024 : 900);
      const mk = async (block) => { const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: ph ? 2 : 1, isMobile: ph, hasTouch: ph, reducedMotion: 'reduce' }); if (block) await ctx.route('**/*.woff2', (r) => r.abort()); const p = await ctx.newPage(); await p.goto(base + c.page, { waitUntil: 'networkidle', timeout: 90000 }); if (!block) await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400); return { ctx, p }; };
      const F = await mk(true); const W = await mk(false);
      for (const [label, css] of Object.entries(c.css || { cur: '' })) {
        const a = await F.p.evaluate(collect, [c.sel, css, '']);
        const n = await F.p.evaluate(collect, [c.sel, css, NEW_FACES]);
        const b = await W.p.evaluate(collect, [c.sel, css, '']);
        const rows = a.map((x, i) => ({ id: x.id, text: x.text, font: x.font, top: x.top, w: x.w, F: x.lines, N: n[i] ? n[i].lines : null, W: b[i] ? b[i].lines : null, hF: x.h, hW: b[i] ? b[i].h : null }));
        res[`${c.page} ${label} ${w}`] = c.sel ? rows : rows.filter((r) => r.F !== r.W || r.N !== r.W);
      }
      await F.ctx.close(); await W.ctx.close();
    }
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(res, null, 1) + '\n');
  await browser.close(); s.close();
})().catch((e) => { console.error(e); process.exit(1); });
