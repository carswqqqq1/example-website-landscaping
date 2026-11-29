// Temporary measuring helper (removed before review). Usage:
//   node .github/shots/inner-shots.js <beforeDir> <afterDir> <outDir> <pagePath>
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('playwright');

const [beforeDir, afterDir, outDir] = process.argv.slice(2, 5).map((v) => path.resolve(v));
const PAGE = process.argv[5] || '/services';
fs.mkdirSync(outDir, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

function serve(root, fontDelay) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) {
      const full = path.join(root, c);
      if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; }
    }
    if (!f) { res.writeHead(404); return res.end('nf'); }
    const send = () => { res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(res); };
    if (fontDelay && f.endsWith('.woff2')) setTimeout(send, fontDelay); else send();
  });
  return new Promise((r) => server.listen(0, () => r(server)));
}

const VIEWPORTS = [
  { name: '390', width: 390, height: 844, scale: 2, mobile: true },
  { name: '768', width: 768, height: 1024, scale: 1, mobile: false },
  { name: '1440', width: 1440, height: 900, scale: 1, mobile: false }
];
const MODES = process.env.FONT_ONLY ? [{ name: 'fonts-delayed-1500ms', fontDelay: 1500, throttle: false, runs: 3, settle: 4000 }] : [
  { name: 'slow4g-cpu4x', fontDelay: 0, throttle: true, runs: 3, settle: 9000 },
  { name: 'fonts-delayed-1500ms', fontDelay: 1500, throttle: false, runs: 3, settle: 4000 }
];

const OBSERVER = () => {
  window.__shifts = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.hadRecentInput) continue;
      window.__shifts.push({
        t: Math.round(e.startTime), v: e.value,
        sources: (e.sources || []).map((s) => {
          const n = s.node; let d = '?';
          if (n && n.nodeType === 1) d = n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
          else if (n) d = '#text in ' + (n.parentElement ? n.parentElement.tagName.toLowerCase() + '.' + (n.parentElement.className || '').toString().split(/\s+/)[0] : '?');
          return d + ' ' + Math.round(s.previousRect.y) + '->' + Math.round(s.currentRect.y) + ' h' + Math.round(s.previousRect.height) + '->' + Math.round(s.currentRect.height);
        })
      });
    }
  }).observe({ type: 'layout-shift', buffered: true });
};

function maxSessionWindow(shifts) {
  let best = 0, cur = 0, start = -1, last = -1;
  for (const s of shifts) {
    if (start < 0 || s.t - last > 1000 || s.t - start > 5000) { cur = 0; start = s.t; }
    cur += s.v; last = s.t; best = Math.max(best, cur);
  }
  return best;
}

async function measure(browser, root, label) {
  const out = {};
  for (const mode of MODES) {
    const server = await serve(root, mode.fontDelay);
    const base = 'http://127.0.0.1:' + server.address().port;
    for (const vp of VIEWPORTS) {
      const runs = [];
      for (let i = 0; i < mode.runs; i++) {
        const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale, isMobile: vp.mobile, hasTouch: vp.mobile });
        await ctx.addInitScript(OBSERVER);
        const page = await ctx.newPage();
        if (mode.throttle) {
          const cdp = await ctx.newCDPSession(page);
          await cdp.send('Network.enable');
          await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        }
        await page.goto(base + PAGE, { waitUntil: 'load', timeout: 60000 });
        await page.waitForTimeout(mode.settle);
        const shifts = await page.evaluate(() => window.__shifts);
        runs.push({ cls: +maxSessionWindow(shifts).toFixed(4), total: +shifts.reduce((a, s) => a + s.v, 0).toFixed(4), shifts: shifts.filter((s) => s.v > 0.0005).map((s) => ({ t: s.t, v: +s.v.toFixed(4), sources: s.sources })) });
        await ctx.close();
      }
      const vals = runs.map((r) => r.cls).sort((a, b) => a - b);
      out[`${mode.name} ${vp.name}`] = { median: vals[Math.floor(vals.length / 2)], max: vals[vals.length - 1], runs };
    }
    server.close();
  }
  // Screenshots after everything has loaded, no throttling.
  const server = await serve(root, 0);
  const base = 'http://127.0.0.1:' + server.address().port;
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale, isMobile: vp.mobile, hasTouch: vp.mobile, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto(base + PAGE, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2500);
    // Small JPEGs at CSS pixel size, so the repo does not grow by tens of MB.
    await page.screenshot({ path: path.join(outDir, `${label}-${vp.name}.jpg`), type: 'jpeg', quality: 68, scale: 'css' });
    const form = await page.$('#quote-starter-form');
    if (form) await form.screenshot({ path: path.join(outDir, `${label}-form-${vp.name}.jpg`), type: 'jpeg', quality: 68, scale: 'css' });
    const h1probe = await page.evaluate(() => {
      const h = document.querySelector('.page-hero h1'); if (!h) return null;
      const cs = getComputedStyle(h); const lh = parseFloat(cs.lineHeight);
      const web = h.getBoundingClientRect().height;
      const fam = cs.fontFamily; const fb = fam.split(',').map((s) => s.trim()).find((s) => /Fallback/.test(s));
      h.style.fontFamily = fb; const fall = h.getBoundingClientRect().height; h.style.fontFamily = '';
      const words = h.textContent.split(' '); const sp = document.createElement('span'); sp.style.whiteSpace = 'nowrap'; h.appendChild(sp);
      const widths = {}; for (const f of [fam.split(',')[0].trim(), fb]) { sp.style.fontFamily = f; sp.textContent = h.firstChild.textContent; widths[f] = +sp.getBoundingClientRect().width.toFixed(1); }
      sp.remove();
      return { fontFamily: fam, fallback: fb, size: cs.fontSize, weight: cs.fontWeight, boxWidth: +h.getBoundingClientRect().width.toFixed(1), webLines: Math.round(web / lh), fallbackLines: Math.round(fall / lh), oneLineWidths: widths };
    });
    const info = await page.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { y: Math.round(b.top), h: Math.round(b.height), w: Math.round(b.width) }; };
      const img = document.querySelector('.inner-hero__photo');
      return { hero: r('.inner-hero'), heading: r('.inner-hero__heading'), media: r('.inner-hero__media'), caption: r('.inner-hero__caption'), nav: r('#nav'), crumbs: r('.breadcrumbs'), firstGroup: r('main > section:nth-of-type(2)'), photoSrc: img ? img.currentSrc : null, scrollW: document.documentElement.scrollWidth };
    });
    info.h1probe = h1probe;
    fs.writeFileSync(path.join(outDir, `${label}-${vp.name}.json`), JSON.stringify(info, null, 2) + '\n');
    await ctx.close();
  }
  server.close();
  return out;
}

async function calibrate(browser, root) {
  const server = await serve(root, 0);
  const base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  const res = await page.evaluate(async () => {
    const sample = ['nav', '#hero', '.promise-row', 'main section:nth-of-type(3)'].map((s) => (document.querySelector(s) || {}).innerText || '').join(' ').replace(/\s+/g, ' ');
    const pairs = [
      ['Alegreya', 400, 'Liberation Serif', 400], ['Alegreya', 500, 'Liberation Serif', 400],
      ['Alegreya', 600, 'Liberation Serif', 700], ['Alegreya', 700, 'Liberation Serif', 700],
      ['Source Sans 3', 400, 'Liberation Sans', 400], ['Source Sans 3', 500, 'Liberation Sans', 400],
      ['Source Sans 3', 600, 'Liberation Sans', 700], ['Source Sans 3', 700, 'Liberation Sans', 700]
    ];
    const ctx2 = document.createElement('canvas').getContext('2d');
    const box = (fam, w) => {
      const d = document.createElement('div');
      d.style.cssText = `position:absolute;left:-9999px;top:0;font:${w} 100px "${fam}";line-height:normal;white-space:nowrap`;
      d.textContent = 'Hxg';
      document.body.appendChild(d);
      const h = d.getBoundingClientRect().height; d.remove(); return h;
    };
    const m = (fam, w) => {
      ctx2.font = `${w} 100px "${fam}"`;
      const t = ctx2.measureText(sample);
      return { width: t.width, asc: t.fontBoundingBoxAscent, desc: t.fontBoundingBoxDescent, lh: box(fam, w) };
    };
    const out = { sampleLength: sample.length, pairs: [] };
    for (const [fam, w, fb, fw] of pairs) {
      await document.fonts.load(`${w} 100px "${fam}"`);
      const a = m(fam, w); const b = m(fb, fw);
      const sa = a.width / b.width;
      out.pairs.push({
        web: `${fam} ${w}`, fallback: `${fb} ${fw}`, web_m: a, fb_m: b,
        sizeAdjust: +(sa * 100).toFixed(2),
        ascentOverride: +((a.asc / 100) / sa * 100).toFixed(2),
        descentOverride: +((a.desc / 100) / sa * 100).toFixed(2),
        lineGapOverride: +(Math.max(0, (a.lh - a.asc - a.desc) / 100) / sa * 100).toFixed(2)
      });
    }
    out.check = await (async () => {
      const r = {};
      for (const f of ['Alegreya Fallback', 'Source Sans 3 Fallback']) r[f] = document.fonts.check(`400 16px "${f}"`);
      return r;
    })();
    return out;
  });
  await ctx.close(); server.close();
  return res;
}

(async () => {
  const browser = await chromium.launch({ args: process.env.HINTING_NONE ? ['--font-render-hinting=none'] : [] });
  const result = {};
  result.before = await measure(browser, beforeDir, 'before');
  result.after = await measure(browser, afterDir, 'after');
  result.summary = {};
  for (const k of Object.keys(result.before)) result.summary[k] = { before_median: result.before[k].median, before_max: result.before[k].max, after_median: result.after[k].median, after_max: result.after[k].max };
  fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(result, null, 2) + '\n');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
