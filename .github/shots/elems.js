// Temporary probe (removed before review): which text blocks change line count when the web fonts
// arrive. Two loads per page and width: fallback faces (F, master's) and the web fonts (W). Lists every h1-h4, p, li and a in the top 2200px whose line count differs.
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
const ALL = JSON.parse(process.env.CASES_FILE ? fs.readFileSync(process.env.CASES_FILE, 'utf8') : process.env.CASES);
const [SI, SN] = (process.env.SHARD || '0/1').split('/').map(Number);
const CASES = ALL.filter((c, i) => i % SN === SI);
function serve() {
  const s = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]); let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) { const full = path.join(root, c); if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; } }
    if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => s.listen(0, () => r(s)));
}
const collect = (sel) => {
  const els = sel ? [...document.querySelectorAll(sel)] : [...document.querySelectorAll('main h1, main h2, main h3, main h4, main p, main li, main a, main dt, main dd, main td, main th, header h1, header p, .page-hero h1, .page-hero p')];
  const seen = new Set();
  return els.filter((el) => { if (seen.has(el)) return false; seen.add(el); const r = el.getBoundingClientRect(); return r.height > 0 && r.top + scrollY < 2200; }).map((el) => {
    const cs = getComputedStyle(el); const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2; const r = el.getBoundingClientRect();
    const id = (el.dataset.probe ? '[' + el.dataset.probe + ']' : '') + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '');
    const rg = document.createRange(); rg.selectNodeContents(el); const rs = [...rg.getClientRects()].filter((q) => q.width > 0); const mb = Math.max(...rs.map((q) => q.bottom)); const ls = rs.filter((q) => Math.abs(q.bottom - mb) < 3); const lw = ls.length ? Math.max(...ls.map((q) => q.right)) - Math.min(...ls.map((q) => q.left)) : 0;
    return { lr: Math.round(100 * lw / Math.max(1, r.width)) / 100, id, top: Math.round(r.top + scrollY), h: Math.round(r.height), w: Math.round(r.width), lines: Math.round(r.height / lh), font: cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.maxWidth, text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 70) };
  });
};
(async () => {
  const s = await serve(); const base = 'http://127.0.0.1:' + s.address().port;
  const browser = await chromium.launch({ args: process.env.HINTING_NONE ? ['--font-render-hinting=none'] : [] });
  const res = {};
  for (const c of CASES) {
    for (const w of c.widths) {
      const ph = w < 700; const h = ph ? 844 : (w < 1000 ? 1024 : 900);
      // A fresh page per candidate and mode, with the candidate CSS (and PR 67's faces for N) added at the end of <head> on DOMContentLoaded.
      const ctxOf = async (block) => { const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: ph ? 2 : 1, isMobile: ph, hasTouch: ph, reducedMotion: 'reduce' }); if (block) await ctx.route('**/*.woff2', (r) => r.abort()); return ctx; };
      const FC = await ctxOf(true); const WC = await ctxOf(false);
      const load = async (ctx, block, text) => {
        const p = await ctx.newPage();
        if (text) await p.addInitScript((t) => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.id = '__probe'; st.textContent = t; document.head.appendChild(st); }); }, text);
        await p.goto(base + c.page, { waitUntil: 'networkidle', timeout: 90000 }); if (!block) await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
        const r = await p.evaluate(collect, c.sel); await p.close(); return r;
      };
      for (const [label, css] of Object.entries(c.css || { cur: '' })) {
        const a = await load(FC, true, css);
        const n = a;
        const b = await load(WC, false, css);
        const rows = a.map((x, i) => ({ id: x.id, text: x.text, font: x.font, top: x.top, w: x.w, wW: b[i] ? b[i].w : null, lrF: x.lr, lrW: b[i] ? b[i].lr : null, F: x.lines, N: n[i] ? n[i].lines : null, W: b[i] ? b[i].lines : null, hF: x.h, hW: b[i] ? b[i].h : null }));
        res[`${c.page} ${label} ${w}`] = c.sel ? rows : rows.filter((r) => r.F !== r.W || r.N !== r.W);
      }
      await FC.close(); await WC.close();
    }
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(res, null, 1) + '\n');
  await browser.close(); s.close();
})().catch((e) => { console.error(e); process.exit(1); });
