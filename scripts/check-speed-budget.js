#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const root = process.cwd();

const budgets = [
  { file: 'styles.css', maxBytes: 210 * 1024 },
  { file: 'script.js', maxBytes: 260 * 1024 },
  { file: 'portfolio.css', maxBytes: 140 * 1024 },
  { file: 'services.css', maxBytes: 170 * 1024 }
];

const imageBudgets = [
  { file: 'img/projects/slide1.webp', maxBytes: 700 * 1024 },
  { file: 'img/projects/slide6.webp', maxBytes: 700 * 1024 },
  { file: 'img/projects/firepit.jpg', maxBytes: 900 * 1024 },
  { file: 'img/projects/fireplace.jpg', maxBytes: 900 * 1024 }
];

const failures = [];

function fileSize(filePath) {
  const fullPath = path.join(root, filePath);
  const stats = fs.statSync(fullPath);
  return stats.size;
}

for (const budget of budgets) {
  const size = fileSize(budget.file);
  if (size > budget.maxBytes) {
    failures.push(`${budget.file} is ${size} bytes (max ${budget.maxBytes})`);
  }
}

for (const budget of imageBudgets) {
  const size = fileSize(budget.file);
  if (size > budget.maxBytes) {
    failures.push(`${budget.file} is ${size} bytes (max ${budget.maxBytes})`);
  }
}

const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
// The homepage hero is one photo in a <picture>, not a rotator: one eager image, preloaded, with its size set.
const heroPhotos = [...indexHtml.matchAll(/<img\b[^>]*class="[^"]*\bhero__photo\b[^"]*"[^>]*>/g)].map((match) => match[0]);
if (heroPhotos.length !== 1) {
  failures.push(`index.html has ${heroPhotos.length} hero photos (expected exactly 1)`);
} else {
  const tag = heroPhotos[0];
  if (/\bloading="lazy"/i.test(tag)) failures.push('index.html hero photo must not be lazy loaded');
  if (!/\bwidth="\d+"/i.test(tag) || !/\bheight="\d+"/i.test(tag)) failures.push('index.html hero photo needs width and height');
}
if (/class="[^"]*\bhero__slide\b/.test(indexHtml)) {
  failures.push('index.html still has hero__slide markup from the old rotator');
}
const heroPreloads = [...indexHtml.matchAll(/<link\b[^>]*rel="preload"[^>]*as="image"[^>]*>/g)].map((match) => match[0]);
for (const tag of heroPreloads) {
  const href = (tag.match(/\bhref="([^"]+)"/) || [])[1];
  if (href && !fs.existsSync(path.join(root, href.replace(/^\//, '')))) {
    failures.push(`index.html preloads ${href}, which does not exist`);
  }
}

if (failures.length) {
  console.error('Speed budget check failed:');
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}

console.log('Speed budget check passed.');
