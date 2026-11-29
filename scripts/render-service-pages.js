#!/usr/bin/env node
/* Server-renders the parts of each service detail page that services.js used
   to inject after load: the trust line (proof strip), the Scope and
   Deliverables list, the typical range, fit, quote guide and proof blurb cards,
   the photo band after the first block, and the Example Projects gallery. It runs services.js itself, so the
   markup is the same template the browser would build, and services.js skips
   anything already in the page. Having it in the HTML stops the layout shift.
   On pages whose head carries the load script that swaps in img[data-src]
   (see holdBack below), the photo band image is written held back until the
   load event, with a noscript copy, the same markup the page had by hand.
   Run after editing services-data.js or services.js: npm run render:service-pages
   npm run check:service-pages (part of check:all) runs the same render without writing
   and fails if any services/*.html would change. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

let markupFor = null;
const window = {
  __collectServiceMarkup: (fn) => { markupFor = fn; }
};
const document = {
  // Service detail pages carry body.service-page, so links get the ../ prefix.
  body: { classList: { contains: (name) => name === 'service-page' }, dataset: {} },
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({})
};
const context = vm.createContext({ window, document, URLSearchParams, console });
vm.runInContext(read('site-config.js'), context);
vm.runInContext(read('services-data.js'), context);
vm.runInContext(read('services.js'), context);
if (typeof markupFor !== 'function') throw new Error('services.js did not hand over its markup builders');

const pad = (n) => ' '.repeat(n);
// One top-level element per line, like the hub render.
const lines = (html, indent) => html
  .replace(/(<(?:article|div|section|a) class="(?:service-proof__item|service-gallery__item|service-range|service-fit|service-quote-guide|service-proof-blurbs|service-band)[ "])/g, '\n$1')
  .trim()
  .split('\n')
  .map((line) => pad(indent) + line)
  .join('\n');

// The load script in the page head that swaps data-src and data-srcset back in.
const SWAP_SCRIPT = "querySelectorAll('img[data-src]')";
// Holds an image back until the load event: an empty SVG with the image's own width and height
// stands in, so nothing moves, and a noscript copy keeps the photo for visitors without script.
// Only used on pages that carry SWAP_SCRIPT, since nothing else would ever load the real file.
function holdBack(html) {
  return html.replace(/<img\b[^>]*>/g, (tag) => {
    const attr = (name) => { const hit = tag.match(new RegExp('\\s' + name + '="([^"]*)"')); return hit ? hit[1] : null; };
    const src = attr('src'); const width = attr('width'); const height = attr('height');
    if (!src || !width || !height) throw new Error('holdBack needs src, width and height: ' + tag);
    const placeholder = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + width + ' ' + height + "'%3E%3C/svg%3E";
    let held = tag.replace(' src="' + src + '"', ' src="' + placeholder + '" data-src="' + src + '"');
    const srcset = attr('srcset');
    if (srcset !== null) held = held.replace(' srcset="' + srcset + '"', ' data-srcset="' + srcset + '"');
    return held + '<noscript>' + tag + '</noscript>';
  });
}

const checkOnly = process.argv.includes('--check');
const stale = [];
const files = fs.readdirSync(path.join(root, 'services')).filter((name) => name.endsWith('.html'));
let rendered = 0;
files.forEach((name) => {
  const file = path.join('services', name);
  let page = read(file);
  const slugMatch = page.match(/<body[^>]*data-service-slug="([^"]+)"/);
  if (!slugMatch) return;
  const markup = markupFor(slugMatch[1]);
  if (!markup) throw new Error(file + ': no service data for ' + slugMatch[1]);

  // Trust line.
  const proofOpen = /(<div[^>]*id="service-proof")[^>]*>/;
  if (!proofOpen.test(page)) throw new Error(file + ': no #service-proof');
  page = page.replace(/(<div[^>]*id="service-proof")[^>]*>[\s\S]*?<\/div>(<!-- \/service-proof -->)?(\s*<\/section>)/, (match, open, marker, tail) =>
    open + ' data-prerendered>\n' + lines(markup.proof, 8) + '\n      </div><!-- /service-proof -->' + tail);

  // Scope and Deliverables list, then the cards right after it.
  page = page.replace(/(<ul[^>]*id="service-what-you-get"[^>]*>)[\s\S]*?<\/ul>(\s*<!-- service-cards -->[\s\S]*?<!-- \/service-cards -->)?/, (match, open) =>
    open + markup.whatYouGet + '</ul>' +
    (markup.cards ? '\n        <!-- service-cards -->\n' + lines(markup.cards, 8) + '\n        <!-- /service-cards -->' : ''));

  // Example Projects gallery (below the fold, but keeps the HTML true to the data).
  if (!/<div[^>]*id="service-gallery"/.test(page)) throw new Error(file + ': no #service-gallery');
  page = page.replace(/(<div[^>]*id="service-gallery")[^>]*>[\s\S]*?<\/div>(<!-- \/service-gallery -->)?/, (match, open) =>
    open + ' data-prerendered>\n' + lines(markup.gallery, 10) + '\n        </div><!-- /service-gallery -->');

  // Photo band after the first service block.
  page = page.replace(/\n\s*<!-- service-band -->[\s\S]*?<!-- \/service-band -->/, '');
  if (markup.band) {
    const blockStart = page.indexOf('<section class="service-block');
    const blockEnd = blockStart === -1 ? -1 : page.indexOf('</section>', blockStart);
    if (blockEnd === -1) throw new Error(file + ': no first service block');
    const at = blockEnd + '</section>'.length;
    const band = page.includes(SWAP_SCRIPT) ? holdBack(markup.band) : markup.band;
    page = page.slice(0, at) + '\n\n    <!-- service-band -->\n' + lines(band, 4) + '\n    <!-- /service-band -->' + page.slice(at);
  }

  rendered += 1;
  const committed = read(file);
  if (page === committed) return;
  if (!checkOnly) { fs.writeFileSync(path.join(root, file), page); return; }
  const was = committed.split('\n');
  const now = page.split('\n');
  let line = 0;
  while (line < was.length && was[line] === now[line]) line += 1;
  stale.push(file + ' (first difference at line ' + (line + 1) + ')');
});
if (checkOnly) {
  if (stale.length) {
    console.error('Service pages differ from what render-service-pages.js would write:\n  ' + stale.join('\n  ') +
      '\nRun npm run render:service-pages and commit the result, or edit services.js or services-data.js instead of the page.');
    process.exit(1);
  }
  console.log('Service page check passed: ' + rendered + ' pages match render-service-pages.js.');
} else {
  console.log('service page markup rendered into ' + rendered + ' pages');
}
