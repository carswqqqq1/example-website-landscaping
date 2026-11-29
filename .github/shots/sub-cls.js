// Temporary measuring helper (removed before review). Usage:
//   node .github/shots/sub-cls.js <beforeDir> <afterDir> <outFile> <pagePath> [shotDir]
// Measures layout shift for the old (15.34em) and new (reserved lines) subtitle rules, with the
// subtitle copy as it is and with " thoughtfully" added before its final full stop.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('playwright');

const [beforeDir, afterDir] = process.argv.slice(2, 4).map((v) => path.resolve(v));
const OUT = path.resolve(process.argv[4]);
const PAGE = process.argv[5] || '/services';
const SHOTS = process.argv[6] ? path.resolve(process.argv[6]) : null;
fs.mkdirSync(path.dirname(OUT), { recursive: true });
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

function addWord(body, file) {
  if (file.endsWith('.html')) return body.replace(/(<p class="inner-hero__sub"[^>]*>[^<]*?)\.<\/p>/, '$1 thoughtfully.</p>');
  if (/services-data(\.min)?\.js$/.test(file)) return body.replace(/(heroSubtext:\s*)(['"])((?:(?!\2).)*?)\.\2/g, '$1$2$3 thoughtfully.$2');
  return body;
}

function serve(root, fontDelay, extra) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    let f = null;
    for (const c of [p, p + '.html', path.join(p, 'index.html')]) {
      const full = path.join(root, c);
      if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) { f = full; break; }
    }
    if (!f) { res.writeHead(404); return res.end('nf'); }
    const send = () => {
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      if (extra && /\.(html|js)$/.test(f)) return res.end(addWord(fs.readFileSync(f, 'utf8'), f));
      fs.createReadStream(f).pipe(res);
    };
    if (fontDelay && f.endsWith('.woff2')) setTimeout(send, fontDelay); else send();
  });
  return new Promise((r) => server.listen(0, () => r(server)));
}

const VIEWPORTS = [
  { name: '390', width: 390, height: 844, scale: 2, mobile: true },
  { name: '768', width: 768, height: 1024, scale: 1, mobile: false },
  { name: '1440', width: 1440, height: 900, scale: 1, mobile: false }
];
const MODES = [
  { name: 'slow4g-cpu4x', fontDelay: 0, throttle: true, runs: 3, settle: 9000 },
  { name: 'fonts-delayed-1500ms', fontDelay: 1500, throttle: false, runs: 3, settle: 4000 }
];
const LAUNCH = { args: process.env.HINTING_NONE ? ['--font-render-hinting=none'] : [] };

const OBSERVER = () => {
  window.__shifts = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.hadRecentInput) continue;
      window.__shifts.push({ t: Math.round(e.startTime), v: e.value, sources: (e.sources || []).map((s) => {
        const n = s.node; let d = '?';
        if (n && n.nodeType === 1) d = n.tagName.toLowerCase() + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/)[0] : '');
        return d + ' ' + Math.round(s.previousRect.y) + '->' + Math.round(s.currentRect.y) + ' h' + Math.round(s.previousRect.height) + '->' + Math.round(s.currentRect.height);
      }) });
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

async function measure(browser, root, extra, label) {
  const out = {};
  for (const mode of MODES) {
    const server = await serve(root, mode.fontDelay, extra);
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
        await page.goto(base + PAGE, { waitUntil: 'load', timeout: 90000 });
        await page.waitForTimeout(mode.settle);
        const shifts = await page.evaluate(() => window.__shifts);
        runs.push({ cls: +maxSessionWindow(shifts).toFixed(4), shifts: shifts.filter((s) => s.v > 0.0005).map((s) => ({ t: s.t, v: +s.v.toFixed(4), sources: s.sources })) });
        await ctx.close();
      }
      const vals = runs.map((r) => r.cls).sort((a, b) => a - b);
      out[`${mode.name} ${vp.name}`] = { median: vals[Math.floor(vals.length / 2)], max: vals[vals.length - 1], runs };
    }
    server.close();
  }
  // Subtitle box and copy at 768 once everything has loaded.
  const server = await serve(root, 0, extra);
  const base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext({ viewport: { width: 768, height: 1024 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(base + PAGE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  out.sub768 = await page.evaluate(() => {
    const e = document.querySelector('.inner-hero__sub'); if (!e) return null;
    const cs = getComputedStyle(e); const lh = parseFloat(cs.lineHeight); const b = e.getBoundingClientRect();
    const range = document.createRange(); range.selectNodeContents(e);
    const textH = range.getBoundingClientRect().height;
    const a = document.querySelector('.inner-hero__actions');
    return { text: e.textContent.trim(), boxH: Math.round(b.height), textLines: Math.round(textH / lh), reservedLines: Math.round(b.height / lh), w: Math.round(b.width), actionsY: a ? Math.round(a.getBoundingClientRect().top) : null };
  });
  if (SHOTS) {
    const hero = await page.$('.inner-hero');
    if (hero) await hero.screenshot({ path: path.join(SHOTS, `${label}-768.jpg`), type: 'jpeg', quality: 55 });
  }
  await ctx.close();
  server.close();
  return out;
}

(async () => {
  const browser = await chromium.launch(LAUNCH);
  const res = { page: PAGE, hinting: process.env.HINTING_NONE ? 'none' : 'full' };
  res.before = await measure(browser, beforeDir, false, 'before');
  res.after = await measure(browser, afterDir, false, 'after');
  res.afterExtraWord = await measure(browser, afterDir, true, 'after-extra-word');
  res.beforeExtraWord = await measure(browser, beforeDir, true, 'before-extra-word');
  await browser.close();
  fs.writeFileSync(OUT, JSON.stringify(res, null, 1) + '\n');
})();
