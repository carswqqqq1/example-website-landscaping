# demo.tryarroyo.com lead flow (restored Nov 24, 2026)

demo.tryarroyo.com is Cloudflare Worker `arroyo-demo-thinkgreen` serving a cleaned mirror of
thinkgreen-az.netlify.app from KV namespace 322b78a643864250bebbb844f00922ee. `worker.js` here is a
copy of the deployed source for reference. It is deployed through the Cloudflare API, not from this repo.

Form flow:
1. The quote form or consult drawer POSTs to demo.tryarroyo.com/api/lead.
2. The Worker checks Origin (demo.tryarroyo.com only), content type and size, then forwards the body
   to https://thinkgreen-az.netlify.app/api/lead (Netlify lead-gateway, then send-ticket-emails).
3. send-ticket-emails sends the owner notification (OWNER_EMAIL) and the customer confirmation by
   Gmail SMTP as carson.elevatemarketing@gmail.com.
4. Only when the customer ticks the optional `sheet_opt_in` box does it append the lead to the
   Google Sheet through the Apps Script webhook (GOOGLE_SHEETS_WEBHOOK_URL).

Netlify deploys come from the Netlify CLI (`netlify deploy --prod --dir . --functions netlify/functions`).
The Cloudflare Pages copy (example-website-landscaping.pages.dev) uses lib/landscape-lead-handler.mjs,
which does not have the opt-in gate yet and has no RESEND_API_KEY.

## Suggested Worker change (not deployed, owner step 2.21)

Checked Nov 2026: `/services/`, `/about/`, `/portfolio/` and `/thank-you/` return 404 on the live
demo because the Worker appends `index.html` to any path ending in `/`, and `/404` returns 200.
`worker.js` in this folder still matches the deployed source. Suggested patch for whoever deploys the
Worker, placed right after the `/api/lead` check and before the `index.html` line:

```js
// Trailing-slash URLs redirect to the clean path. Preview keys under /p/ stay untouched.
if (!isPreview && p.length > 1 && p.endsWith('/')) {
  return Response.redirect(u.origin + u.pathname.replace(/\/+$/, '') + u.search, 301);
}
// The 404 page itself answers with a real 404 status.
if (p === '/404' || p === '/404.html') {
  const nf = await env.SITE.get('/404.html', { type: 'arrayBuffer' });
  return new Response(nf, { status: 404, headers: { 'content-type': T.html, ...extra } });
}
```

After deploying, `/services/` should 301 to `/services`, `/404` should return 404, and every
`/p/<slug>` preview should behave exactly as before.

## Preview open counts (Dec 7, 2026, not deployed)

`worker.js` here now counts opens of the `/p/<slug>` previews. The original request handling is
unchanged inside `serve()`. The new code only wraps it, so the same wrapper can be pasted around the
deployed source if that has drifted from this copy.

What counts: a GET of a `/p/<slug>` page that is served as HTML with status 200. Each one adds 1 to
the KV key `view:<slug>:<YYYY-MM-DD>`, with the date in America/Phoenix. The write runs in
`ctx.waitUntil` after the page is returned, and every KV error is swallowed.

Not counted: HEAD and other methods, images and other files under `/p/<slug>/`, missing slugs, the
main demo, requests with `X-Arroyo-Check: 1`, link prefetches (`Sec-Purpose` or `Purpose: prefetch`),
a missing or very short user agent, and bot, crawler, link preview and script user agents (Googlebot,
Slackbot, facebookexternalhit, WhatsApp, HeadlessChrome, curl, python and similar). Some email
security scanners use a normal browser user agent and will still count.

Deploy steps for whoever deploys the Worker:
1. Optional but recommended: create a KV namespace for counts and bind it as `VIEWS`. Without it the
   counts go into `SITE` under `view:` keys, which never collide with served paths (those all start
   with `/`), but a preview sync that deletes unknown keys in `SITE` would wipe them.
2. Set the secret `VIEWS_KEY` to a long random value (for example `openssl rand -hex 24`). Until it
   is set, `/__views` answers 404.
3. Optional vars: `VIEW_SLUG_DAY_CAP` (default 25 counted opens per slug per day) and `VIEW_WRITE_CAP`
   (default 300 writes per Worker isolate per day).
4. Upload as a new version first, check the steps below on its preview URL, then promote it.

Reading counts:

```
curl -s -H "X-Arroyo-Views-Key: $VIEWS_KEY" "https://demo.tryarroyo.com/__views?date=2026-12-07"
{"ok":true,"date":"2026-12-07","timezone":"America/Phoenix","total":5,"counts":{"some-slug":3,"other-slug":2}}
```

No `date` means today in Phoenix. Wrong or missing key gives 401, bad date gives 400.

Limits: each counted open costs one KV read and one KV write. The free plan allows about 1,000 writes
a day for the whole account, shared with the main site's lead form and the preview publishing. The
per slug cap stops one refresh loop from eating that, and the isolate cap is a rough backstop. KV
read then write is not atomic, so two opens of the same slug within about a second can count as one.

Local test, no network: `node docs/demo-tryarroyo/test-views.mjs`.
