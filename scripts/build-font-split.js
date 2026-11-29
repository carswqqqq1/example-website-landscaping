#!/usr/bin/env node
// Splits fonts.css into two sheets, so on the pages that use them only the three preloaded
// weights (Alegreya 500, Source Sans 3 400 and Source Sans 3 600) can download before the first paint.
//
//   fonts-home.css  the three preloaded faces, a placeholder for every other web font face,
//                   and the matched fallback faces. Linked in the head of 39 pages: the
//                   homepage, about, portfolio, services, all nine service pages and most
//                   city and guide pages (grep -l fonts-home.min.css *.html services/*.html).
//   fonts-late.css  every other web font face. Those pages add it after the load event.
//
// A placeholder has the same family, weight and style as the face it stands in for, but its
// unicode-range covers one private use character that the site never prints, so it never
// downloads. Text in that weight keeps the matched fallback face (Alegreya Fallback or Source
// Sans 3 Fallback) until fonts-late.css arrives, the same as it renders now while those files
// load. Without the placeholder the browser would draw that text as a fake bold of the 500 or
// 400 face, which has different widths, so the swap could move text.
//
// fonts.css stays the one source. Every other page keeps linking fonts.min.css.
//
//   node scripts/build-font-split.js          rewrite fonts-home.css and fonts-late.css
//   node scripts/build-font-split.js --check  fail if either file is out of date
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'fonts.css');
const LEAD = path.join(ROOT, 'fonts-home.css');
const LATE = path.join(ROOT, 'fonts-late.css');
// Must match the three <link rel="preload" as="font"> lines on every page that links fonts-home.css.
// Source Sans 3 600 is the button and label weight, so buttons draw in the brand face from the first paint.
const PRELOADED = new Set(['Alegreya|normal|500', 'Source Sans 3|normal|400', 'Source Sans 3|normal|600']);
const PLACEHOLDER_RANGE = 'U+E000';
const HEADER = '/* Generated from fonts.css by scripts/build-font-split.js. Edit fonts.css and run npm run build:css. */\n';

const css = fs.readFileSync(SOURCE, 'utf8');
const blocks = [];
const re = /(\/\*[\s\S]*?\*\/\s*)?@font-face\s*\{([\s\S]*?)\}/g;
let m;
while ((m = re.exec(css))) {
  const body = m[2];
  const prop = (name) => {
    const hit = body.match(new RegExp('(?:^|;|\\s)' + name + '\\s*:\\s*([^;]+);'));
    return hit ? hit[1].trim() : '';
  };
  blocks.push({
    text: m[0].replace(/^\/\*[\s\S]*?\*\/\s*/, '').trim(),
    comment: (m[1] || '').trim(),
    family: prop('font-family').replace(/['"]/g, ''),
    style: prop('font-style') || 'normal',
    weight: prop('font-weight') || '400',
    webFont: /url\(/.test(prop('src'))
  });
}
if (!blocks.length) throw new Error('No @font-face rules found in fonts.css');

const lead = [];
const late = [];
for (const b of blocks) {
  if (!b.webFont) { lead.push((b.comment ? b.comment + '\n' : '') + b.text); continue; }
  if (PRELOADED.has(b.family + '|' + b.style + '|' + b.weight)) { lead.push(b.text); continue; }
  late.push(b.text);
  lead.push(b.text
    .replace(/font-display\s*:[^;]+;\s*/, '')
    .replace(/unicode-range\s*:[^;]+;/, 'unicode-range: ' + PLACEHOLDER_RANGE + ';'));
}
const missing = [...PRELOADED].filter((key) => !blocks.some((b) => b.webFont && key === b.family + '|' + b.style + '|' + b.weight));
if (missing.length) throw new Error('Preloaded face not in fonts.css: ' + missing.join(', '));

const leadOut = HEADER + '/* Placeholders (unicode-range ' + PLACEHOLDER_RANGE + ') keep the fallback face for the weights in fonts-late.css until it loads. */\n' + lead.join('\n\n') + '\n';
const lateOut = HEADER + late.join('\n\n') + '\n';

if (process.argv.includes('--check')) {
  const stale = [[LEAD, leadOut], [LATE, lateOut]].filter(([file, out]) => !fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== out);
  if (stale.length) {
    console.error('Out of date: ' + stale.map(([file]) => path.basename(file)).join(', ') + '. Run node scripts/build-font-split.js.');
    process.exit(1);
  }
  console.log('Font split check passed: fonts-home.css and fonts-late.css match fonts.css.');
} else {
  fs.writeFileSync(LEAD, leadOut);
  fs.writeFileSync(LATE, lateOut);
  console.log('Wrote fonts-home.css (' + lead.length + ' rules) and fonts-late.css (' + late.length + ' rules).');
}
