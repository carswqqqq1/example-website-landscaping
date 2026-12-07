// Local test for the preview open counter in worker.js. No network, no Cloudflare account.
// Run: node docs/demo-tryarroyo/test-views.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'views-'));
writeFileSync(join(tmp, 'worker.mjs'), readFileSync(join(here, 'worker.js')));
const worker = (await import(pathToFileURL(join(tmp, 'worker.mjs')).href)).default;

const enc = (s) => new TextEncoder().encode(s).buffer;
function makeKV(seed = {}, opts = {}) {
  const m = new Map(Object.entries(seed).map(([k, v]) => [k, { v, meta: null }]));
  return {
    m,
    async get(k, o) {
      if (opts.failGet && k.startsWith('view:')) throw new Error('KV get failed');
      const e = m.get(k); if (!e) return null;
      if (o && o.type === 'arrayBuffer') return typeof e.v === 'string' ? enc(e.v) : e.v;
      return typeof e.v === 'string' ? e.v : new TextDecoder().decode(e.v);
    },
    async put(k, v, o) {
      if (opts.putDelay) await new Promise((r) => setTimeout(r, opts.putDelay));
      if (opts.failPut) throw new Error('KV put failed: 429 too many requests');
      m.set(k, { v, meta: (o && o.metadata) || null });
    },
    async list({ prefix, cursor }) {
      const all = [...m.keys()].filter((k) => k.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0, page = all.slice(start, start + 2); // tiny pages to test paging
      const done = start + 2 >= all.length;
      return { keys: page.map((name) => ({ name, metadata: m.get(name).meta })), list_complete: done, cursor: done ? undefined : String(start + 2) };
    },
  };
}
const site = () => ({
  '/index.html': '<h1>Mesa Wren</h1>', '/404.html': '<h1>404</h1>',
  '/p/acme-landscaping/index.html': '<h1>Acme preview</h1>',
  '/p/acme-landscaping/img/a.jpg': 'jpgbytes',
  '/p/desert-pro/index.html': '<h1>Desert Pro preview</h1>',
});
const BROWSER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function hit(env, path, { ua = BROWSER, method = 'GET', headers = {} } = {}) {
  const jobs = [];
  const ctx = { waitUntil: (p) => jobs.push(p) };
  const t0 = Date.now();
  const res = await worker.fetch(new Request('https://demo.tryarroyo.com' + path, { method, headers: { 'user-agent': ua, ...headers } }), env, ctx);
  const ms = Date.now() - t0;
  const body = method === 'HEAD' ? '' : await res.text();
  await Promise.all(jobs); // waitUntil promises must never reject
  return { res, body, ms, jobs: jobs.length };
}
const RealDate = Date;
function at(iso) { // freeze "now" for the Phoenix date checks
  const fixed = new RealDate(iso).getTime();
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } };
}
const restore = () => { globalThis.Date = RealDate; };
let n = 0; const ok = (msg) => console.log(`ok ${++n} ${msg}`);

// 1. A real browser open counts, and the response is the same page with no new headers.
at('2026-12-07T15:00:00Z');
let env = { SITE: makeKV(site()) };
let r = await hit(env, '/p/acme-landscaping');
assert.equal(r.res.status, 200); assert.equal(r.body, '<h1>Acme preview</h1>');
assert.deepEqual([...r.res.headers.keys()].sort(), ['cache-control', 'content-type']);
assert.equal(await env.SITE.get('view:acme-landscaping:2026-12-07'), '1');
await hit(env, '/p/acme-landscaping/', { ua: CHROME });
assert.equal(await env.SITE.get('view:acme-landscaping:2026-12-07'), '2');
ok('browser opens count (iPhone Safari, desktop Chrome), page and headers unchanged');

// 2. Bots, fetchers and link unfurlers are served but not counted.
const bots = ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'curl/8.5.0', 'python-requests/2.32.3',
  'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)', 'facebookexternalhit/1.1;line-poker/1.0', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
  'WhatsApp/2.23.20.0', 'Mozilla/5.0 (Windows NT 6.1; WOW64) SkypeUriPreview Preview/0.5', 'Wget/1.21.4', '', 'Mozilla/5.0'];
for (const ua of bots) { const b = await hit(env, '/p/acme-landscaping', { ua }); assert.equal(b.res.status, 200); assert.equal(b.jobs, 0, ua); }
assert.equal(await env.SITE.get('view:acme-landscaping:2026-12-07'), '2');
ok(`${bots.length} bot or fetcher user agents served and skipped`);

// 3. Our own checks and browser prefetches are skipped. HEAD, assets and missing slugs are skipped.
for (const h of [{ 'X-Arroyo-Check': '1' }, { 'Sec-Purpose': 'prefetch' }, { Purpose: 'prefetch' }]) {
  const c = await hit(env, '/p/acme-landscaping', { headers: h }); assert.equal(c.res.status, 200); assert.equal(c.jobs, 0);
}
assert.equal((await hit(env, '/p/acme-landscaping', { method: 'HEAD' })).jobs, 0);
assert.equal((await hit(env, '/p/acme-landscaping/img/a.jpg')).jobs, 0);
const missing = await hit(env, '/p/no-such-lead'); assert.equal(missing.res.status, 404); assert.equal(missing.jobs, 0);
assert.equal((await hit(env, '/')).jobs, 0);
assert.equal(await env.SITE.get('view:acme-landscaping:2026-12-07'), '2');
ok('X-Arroyo-Check: 1, prefetch, HEAD, images, missing slugs and the main demo are not counted');

// 4. Phoenix date rollover: 6:59 UTC is still the day before in Phoenix, 7:00 UTC is the new day.
at('2026-12-08T06:59:59Z'); await hit(env, '/p/desert-pro');
at('2026-12-08T07:00:00Z'); await hit(env, '/p/desert-pro');
assert.equal(await env.SITE.get('view:desert-pro:2026-12-07'), '1');
assert.equal(await env.SITE.get('view:desert-pro:2026-12-08'), '1');
ok('date key follows America/Phoenix (11:59:59 PM Dec 7 vs 12:00 AM Dec 8)');

// 5. KV failures and slow KV never touch the preview response.
at('2026-12-07T16:00:00Z');
for (const o of [{ failPut: true }, { failGet: true }]) {
  const e = { SITE: makeKV(site(), o) };
  const f = await hit(e, '/p/acme-landscaping'); assert.equal(f.res.status, 200); assert.equal(f.body, '<h1>Acme preview</h1>'); assert.equal(f.jobs, 1);
}
{
  const e = { SITE: makeKV(site(), { putDelay: 1500 }) };
  const jobs = []; const t0 = RealDate.now();
  const res = await worker.fetch(new Request('https://demo.tryarroyo.com/p/acme-landscaping', { headers: { 'user-agent': BROWSER } }), e, { waitUntil: (p) => jobs.push(p) });
  const ms = RealDate.now() - t0; assert.ok(ms < 200, `served in ${ms} ms`); assert.equal(await res.text(), '<h1>Acme preview</h1>');
  await Promise.all(jobs);
}
{ const e = { SITE: makeKV(site()) }; const f = await worker.fetch(new Request('https://demo.tryarroyo.com/p/acme-landscaping', { headers: { 'user-agent': BROWSER } }), e); assert.equal(f.status, 200); }
ok('KV put failure, KV get failure, a 1.5 s slow put and a missing ctx all still serve the preview at once');

// 6. Write caps keep the free plan safe.
{
  const e = { SITE: makeKV(site()) };
  for (let i = 0; i < 30; i++) await hit(e, '/p/acme-landscaping');
  assert.equal(await e.SITE.get('view:acme-landscaping:2026-12-07'), '25');
  const e2 = { SITE: makeKV(site()), VIEW_SLUG_DAY_CAP: '3' };
  for (let i = 0; i < 5; i++) await hit(e2, '/p/desert-pro');
  assert.equal(await e2.SITE.get('view:desert-pro:2026-12-07'), '3');
}
ok('per slug per day cap holds at 25 by default and follows VIEW_SLUG_DAY_CAP');

// 6b. The isolate cap holds when opens overlap: 10 slugs at once with VIEW_WRITE_CAP=3 make 3 writes.
{
  const seed = site();
  for (let i = 0; i < 10; i++) seed[`/p/lead-${i}/index.html`] = `<h1>Lead ${i}</h1>`;
  const kv = makeKV(seed, { putDelay: 20 });
  const realGet = kv.get.bind(kv);
  kv.get = async (k, o) => { if (k.startsWith('view:')) await new Promise((r) => setTimeout(r, 20)); return realGet(k, o); };
  at('2026-12-09T16:00:00Z'); // a new Phoenix day so the isolate budget starts at 0
  const e = { SITE: kv, VIEW_WRITE_CAP: '3' };
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) => hit(e, `/p/lead-${i}`)));
  results.forEach((x, i) => { assert.equal(x.res.status, 200); assert.equal(x.body, `<h1>Lead ${i}</h1>`); });
  const written = [...kv.m.keys()].filter((k) => k.startsWith('view:')).length;
  assert.equal(written, 3, `wrote ${written}`);
  at('2026-12-07T16:00:00Z');
}
ok('isolate write cap holds under 10 overlapping opens (3 writes with VIEW_WRITE_CAP=3), every page still served');

// 7. A separate VIEWS namespace is used when it is bound, and SITE is left alone.
{
  const e = { SITE: makeKV(site()), VIEWS: makeKV() };
  await hit(e, '/p/acme-landscaping');
  assert.equal(await e.VIEWS.get('view:acme-landscaping:2026-12-07'), '1');
  assert.equal(await e.SITE.get('view:acme-landscaping:2026-12-07'), null);
}
ok('VIEWS binding is preferred over SITE');

// 8. /__views is closed until VIEWS_KEY is set, needs the header, and returns one date.
{
  const e = { SITE: makeKV(site()) };
  for (let i = 0; i < 3; i++) await hit(e, '/p/acme-landscaping');
  await hit(e, '/p/desert-pro');
  at('2026-12-08T16:00:00Z'); await hit(e, '/p/desert-pro'); at('2026-12-07T16:00:00Z');
  e.SITE.m.set('view:old-lead:2026-12-07', { v: '4', meta: null }); // a key without metadata still reads
  let v = await hit(e, '/__views?date=2026-12-07'); assert.equal(v.res.status, 404);
  e.VIEWS_KEY = 'test-placeholder';
  v = await hit(e, '/__views?date=2026-12-07'); assert.equal(v.res.status, 401);
  v = await hit(e, '/__views?date=2026-12-07', { headers: { 'X-Arroyo-Views-Key': 'wrong' } }); assert.equal(v.res.status, 401);
  v = await hit(e, '/__views?date=12/07/2026', { headers: { 'X-Arroyo-Views-Key': 'test-placeholder' } }); assert.equal(v.res.status, 400);
  v = await hit(e, '/__views?date=2026-12-07', { headers: { 'X-Arroyo-Views-Key': 'test-placeholder' } });
  assert.equal(v.res.status, 200); assert.equal(v.res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(JSON.parse(v.body), { ok: true, date: '2026-12-07', timezone: 'America/Phoenix', total: 8, counts: { 'acme-landscaping': 3, 'desert-pro': 1, 'old-lead': 4 } });
  v = await hit(e, '/__views?date=2026-12-08', { headers: { 'X-Arroyo-Views-Key': 'test-placeholder' } });
  assert.deepEqual(JSON.parse(v.body).counts, { 'desert-pro': 1 });
  assert.equal(JSON.stringify(JSON.parse(v.body)).includes('test-placeholder'), false);
}
ok('/__views: 404 without VIEWS_KEY, 401 bad key, 400 bad date, JSON counts for the date');

restore();
console.log(`all ${n} checks passed`);
