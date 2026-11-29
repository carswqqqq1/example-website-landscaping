// Temporary probe (removed before review): which text elements change height when the web fonts
// replace the fallback faces. Loads each page twice per width, once with every .woff2 blocked
// (fallback only) and once with fonts ready, and lists elements whose height differs.
//   node font-diff.js <root> <outFile>     env PAGES="/a,/b" WIDTHS="390,768,1440" HINTING_NONE=1
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]); const out = path.resolve(process.argv[3]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
const PAGES = (process.env.PAGES || '/reviews').split(',');
const WIDTHS = (process.env.WIDTHS || '390,768,1280,1440,1920').split(',').map(Number);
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
  const pathOf = (el) => { const parts = []; while (el && el !== document.body) { const i = [...el.parentNode.children].indexOf(el) + 1; parts.unshift(el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.classList[0] ? '.' + el.classList[0] : '') + ':' + i); el = el.parentNode; } return parts.join('>'); };
  const o = {};
  for (const el of document.body.querySelectorAll('*')) {
    if (!el.getClientRects().length) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const r = el.getBoundingClientRect(); if (r.top + scrollY > 2600) continue;
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 0;
    const cs = getComputedStyle(el); const m = document.createElement('span');
    for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'textTransform', 'wordSpacing', 'fontVariant', 'fontStretch', 'fontFeatureSettings']) m.style[k] = cs[k];
    m.style.cssText += ';position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap';
    m.textContent = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
    document.body.appendChild(m); const nw = m.getBoundingClientRect().width; m.remove();
    o[pathOf(el)] = { nw: Math.round(nw * 10) / 10, face: cs.fontFamily.split(',')[0].replace(/["']/g, '') + ' ' + cs.fontWeight + (cs.fontStyle === 'italic' ? ' i' : ''), h: Math.round(r.height * 10) / 10, w: Math.round(r.width), top: Math.round(r.top + scrollY), lines: lh ? Math.round(r.height / lh) : null, text: el.textContent.trim().slice(0, 50), font: getComputedStyle(el).fontFamily.split(',')[0] + ' ' + getComputedStyle(el).fontWeight + ' ' + getComputedStyle(el).fontSize };
  }
  return o;
};
(async () => {
  const s = await serve(); const base = 'http://127.0.0.1:' + s.address().port;
  const browser = await chromium.launch({ args: process.env.HINTING_NONE ? ['--font-render-hinting=none'] : [] });
  const res = {}; const faces = {};
  for (const w of WIDTHS) {
    const ctxF = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
    await ctxF.route('**/*.woff2', (r) => r.abort());
    const ctxW = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
    const pf = await ctxF.newPage(); const pw = await ctxW.newPage();
    for (const p of PAGES) {
      await pf.goto(base + p, { waitUntil: 'networkidle' }); await pf.waitForTimeout(400);
      await pw.goto(base + p, { waitUntil: 'networkidle' }); await pw.evaluate(() => document.fonts.ready); await pw.waitForTimeout(400);
      const a = await pf.evaluate(collect); const b = await pw.evaluate(collect);
      for (const k of Object.keys(b)) if (a[k] && a[k].nw > 0 && b[k].nw > 0) { const f = (faces[b[k].face] = faces[b[k].face] || { web: 0, fallback: 0, n: 0, sizes: {} }); f.web += b[k].nw; f.fallback += a[k].nw; f.n += 1; const sz = b[k].font.split(' ').pop(); f.sizes[sz] = (f.sizes[sz] || 0) + 1; }
      const diffs = [];
      for (const k of Object.keys(b)) if (a[k] && Math.abs(a[k].h - b[k].h) >= 1) diffs.push({ fillF: +(a[k].nw / a[k].w).toFixed(3), fillW: +(b[k].nw / b[k].w).toFixed(3), el: k.split('>').slice(-3).join('>'), text: b[k].text, font: b[k].font, w: b[k].w, top: b[k].top, fallback: a[k].h, web: b[k].h, linesF: a[k].lines, linesW: b[k].lines });
      if (diffs.length) res[`${w} ${p}`] = diffs;
    }
    await ctxF.close(); await ctxW.close();
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  for (const f of Object.values(faces)) f.ratio = +(f.web / f.fallback).toFixed(4);
  fs.writeFileSync(out, JSON.stringify({ faces, diffs: res }, null, 1) + '\n');
  await browser.close(); s.close();
})().catch((e) => { console.error(e); process.exit(1); });
