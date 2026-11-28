// Temporary screenshot helper (removed before review). Usage:
//   node .github/shots/feature-shots.js <siteDir> <outDir> lead|steps
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('playwright');

const [root, outDir, mode] = process.argv.slice(2).map((v, i) => (i < 2 ? path.resolve(v) : v));
fs.mkdirSync(outDir, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

function resolveFile(urlPath) {
  let p = decodeURIComponent(urlPath.split('?')[0]);
  const candidates = [p, p + '.html', path.join(p, 'index.html')];
  for (const c of candidates) {
    const f = path.join(root, c);
    if (f.startsWith(root) && fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  }
  return null;
}
const server = http.createServer((req, res) => {
  const f = resolveFile(req.url);
  if (!f) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900, scale: 1, mobile: false },
  { name: '390', width: 390, height: 844, scale: 2, mobile: true }
];
const metrics = {};

async function settle(page) {
  await page.addStyleTag({ content: '.reveal{opacity:1!important;transform:none!important;transition:none!important}*{scroll-behavior:auto!important}' });
  await page.waitForTimeout(400);
}

async function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

async function lead(page, vp) {
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await settle(page);
  const el = page.locator('#lead-preview');
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await el.screenshot({ path: path.join(outDir, `lead-preview-${vp.name}.png`) });
  metrics[`lead-${vp.name}`] = { visible: await el.isVisible(), overflow: await overflow(page), height: await el.evaluate((n) => n.offsetHeight) };
}

async function steps(page, vp) {
  const shot = async (name) => {
    const panel = page.locator('.consult-drawer__panel');
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(outDir, `steps-${name}-${vp.name}.png`) });
    metrics[`${name}-${vp.name}`] = { overflow: await overflow(page), panelScrollWidth: await panel.evaluate((n) => n.scrollWidth - n.clientWidth), focused: await page.evaluate(() => { const a = document.activeElement; return a ? (a.id || a.tagName) + (a.textContent ? ':' + a.textContent.trim().slice(0, 40) : '') : ''; }) };
  };
  await page.goto(base + '/free-consultation?source=homepage_nav&autostart=1', { waitUntil: 'networkidle' });
  await settle(page);
  await page.waitForSelector('#consult-drawer.is-open');
  await shot('1-empty');
  // Next with nothing picked shows an error
  await page.click('[data-consult-next="1"]');
  await shot('1-error');
  // Keyboard: pick project, then the project type
  await page.focus('#consult-type-project');
  await page.keyboard.press('Space');
  await page.selectOption('#consult-service', 'Hardscaping');
  await shot('1-filled');
  await page.focus('[data-consult-next="1"]');
  await page.keyboard.press('Enter');
  await shot('2');
  await page.selectOption('#consult-project-yard-size', 'Medium');
  await page.selectOption('#consult-estimated-timeline', '1-3 months');
  await page.selectOption('#consult-budget-range', '$25,000 - $60,000');
  await page.click('[data-consult-back="2"]');
  await shot('back-to-1');
  await page.click('[data-consult-next="1"]');
  await page.click('[data-consult-next="2"]');
  await shot('3');
  await page.fill('#consult-full-name', 'Riley Example');
  await page.fill('#consult-phone', '4805550177');
  await page.fill('#consult-city', 'Scottsdale');
  await page.check('#consult-contact-consent');
  await shot('3-filled');
  const values = await page.evaluate(() => {
    const f = document.getElementById('consult-drawer-form');
    const o = {}; new FormData(f).forEach((v, k) => { if (v) o[k] = String(v); });
    return o;
  });
  metrics[`payload-${vp.name}`] = values;
  await Promise.all([page.waitForURL(/thank-you/), page.click('#consult-submit')]);
  await page.waitForLoadState('networkidle');
  await settle(page);
  await page.screenshot({ path: path.join(outDir, `steps-confirmation-${vp.name}.png`) });
  metrics[`confirmation-${vp.name}`] = { text: await page.locator('#ty-sample-note').innerText().catch(() => '') };
}

let base = '';
(async () => {
  await new Promise((r) => server.listen(0, r));
  base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale, isMobile: vp.mobile, hasTouch: vp.mobile });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { (metrics.errors = metrics.errors || []).push(vp.name + ': ' + e.message); });
    try {
      if (mode === 'lead') await lead(page, vp); else await steps(page, vp);
    } catch (e) {
      (metrics.failures = metrics.failures || []).push(vp.name + ': ' + e.message);
      await page.screenshot({ path: path.join(outDir, `failure-${vp.name}.png`) }).catch(() => {});
    }
    await ctx.close();
  }
  await browser.close();
  server.close();
  fs.writeFileSync(path.join(outDir, 'metrics.json'), JSON.stringify(metrics, null, 2));
  console.log(JSON.stringify(metrics, null, 2));
})();
