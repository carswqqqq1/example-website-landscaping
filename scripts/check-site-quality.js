#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const root = process.cwd();
const servicesDir = path.join(root, 'services');

const htmlFiles = fs.readdirSync(root)
  .filter((file) => file.endsWith('.html'))
  .concat(
    fs.readdirSync(servicesDir)
      .filter((file) => file.endsWith('.html'))
      .map((file) => path.join('services', file))
  );

const mainIndexedPages = [
  'index.html',
  'services.html',
  'portfolio.html',
  'resources.html',
  'scottsdale-landscaping.html',
  'phoenix-landscaping.html'
];
const utilityPages = new Set([
  '404.html',
  'thank-you.html'
]);

const failures = [];
const warnings = [];
const envExamplePath = path.join(root, '.env.example');
const legacyManifestPath = path.join(root, 'site.webmanifest');
const pricingDocPath = path.join(root, 'docs', 'pricing-and-contracts.md');
const sitemapPath = path.join(root, 'sitemap.xml');

function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

function routeToFile(route) {
  const cleanRoute = String(route || '/').replace(/\/+$/, '') || '/';
  if (cleanRoute === '/') return 'index.html';
  return `${cleanRoute.replace(/^\//, '')}.html`;
}

function extractSitemapRoutes() {
  if (!fs.existsSync(sitemapPath)) {
    failures.push('sitemap.xml: missing sitemap');
    return [];
  }

  const sitemap = fs.readFileSync(sitemapPath, 'utf8');
  return [...sitemap.matchAll(/<loc>https:\/\/demo\.tryarroyo\.com([^<]*)<\/loc>/g)]
    .map((match) => match[1] || '/');
}

function hasRealQuotePath(html) {
  return /href="\/free-consultation\?[^"]*autostart=1/i.test(html) ||
    /href="\/free-consultation(?:["#?])/i.test(html);
}

function hasOnlyOnPageQuotePath(html) {
  return /(?:Start Project Review|Get a Free Quote|Get Quote)[\s\S]{0,120}href="#/i.test(html) ||
    /href="#[^"]*(?:consultation|quote|contact)[^"]*"/i.test(html);
}

function stripTags(value) {
  return String(value || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractQuoteCtas(html) {
  return [...html.matchAll(/<a\b[^>]*href="([^"]*free-consultation[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((match) => ({
      href: match[1],
      text: stripTags(match[2])
    }))
    .filter((cta) => cta.text);
}

function isGenericQuoteText(text) {
  return /^(?:Contact|Quote|Project Review|Get Quote|Start Project Review|Get a Free Quote|Request My Project Review)$/i.test(text);
}

function getAttr(tag, attr) {
  const match = tag.match(new RegExp(`\\s${attr}="([^"]*)"`, 'i'));
  return match ? match[1].trim() : '';
}

function isExternalAsset(assetPath) {
  return /^(?:https?:)?\/\//i.test(assetPath) || /^data:/i.test(assetPath);
}

function normalizeLocalAssetPath(assetPath, file) {
  if (!assetPath || isExternalAsset(assetPath)) return null;

  const cleanPath = assetPath.split('?')[0].split('#')[0];
  const fileDir = path.dirname(file);
  const joined = cleanPath.startsWith('/')
    ? cleanPath.replace(/^\/+/, '')
    : path.normalize(path.join(fileDir === '.' ? '' : fileDir, cleanPath));

  return joined.replace(/\\/g, '/');
}

function localAssetExists(assetPath, file) {
  const localPath = normalizeLocalAssetPath(assetPath, file);
  return !localPath || fs.existsSync(path.join(root, localPath));
}

function extractMetaImagePath(html, metaName) {
  const escapedName = metaName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`<meta\\s+(?:property|name)="${escapedName}"\\s+content="([^"]+)"`, 'i')) ||
    html.match(new RegExp(`<meta\\s+content="([^"]+)"\\s+(?:property|name)="${escapedName}"`, 'i'));
  if (!match) return '';

  try {
    const url = new URL(match[1]);
    return url.pathname.replace(/^\/+/, '');
  } catch {
    return match[1].replace(/^\/+/, '');
  }
}

const sitemapRoutes = extractSitemapRoutes();
const sitemapFiles = sitemapRoutes.map(routeToFile);
const sitemapFileSet = new Set(sitemapFiles);

// HTML checks
htmlFiles.forEach((file) => {
  const html = read(file);
  const isIndexedPage = sitemapFileSet.has(file);

  const manifestMatches = html.match(/rel="manifest"/g) || [];
  if (manifestMatches.length > 1) {
    failures.push(`${file}: duplicate manifest links`);
  }

  if (/https:\/\/fonts\.googleapis\.com/i.test(html)) {
    failures.push(`${file}: external Google Fonts reference found`);
  }

  if (/href="\/#reviews"/i.test(html)) {
    failures.push(`${file}: homepage reviews anchor fallback still present`);
  }

  if (/href="\/#contact"/i.test(html) && file !== 'index.html') {
    failures.push(`${file}: homepage contact fallback still present`);
  }

  if (file === 'index.html' && /<script src="\/site-config\.js"(?![^>]*defer)/i.test(html)) {
    failures.push(`${file}: site-config.js is not deferred`);
  }

  if (file === 'index.html' && /<script src="\/script\.min\.js"(?![^>]*defer)/i.test(html)) {
    failures.push(`${file}: script.min.js is not deferred`);
  }

  if (!/<title>[^<]{12,}<\/title>/i.test(html)) {
    failures.push(`${file}: missing useful title`);
  }

  if (!/<meta name="description" content="[^"]{50,}"/i.test(html)) {
    failures.push(`${file}: missing useful meta description`);
  }

  if (!utilityPages.has(file) && !/rel="canonical"/i.test(html)) {
    failures.push(`${file}: missing canonical link`);
  }

  if (/<script src="[^"]*\.js(?!\?v=)/i.test(html) || /<link rel="stylesheet" href="[^"]*\.css(?!\?v=)/i.test(html)) {
    failures.push(`${file}: unversioned CSS or JS asset reference`);
  }

  if (/Start Project Review|Get a Free Quote|Get Quote/i.test(html) && !hasRealQuotePath(html)) {
    failures.push(`${file}: quote CTA does not link to the real quote path`);
  }

  if (hasOnlyOnPageQuotePath(html) && !/free-consultation\.html|index\.html/.test(file)) {
    failures.push(`${file}: high-intent quote/contact CTA still points only to an on-page anchor`);
  }

  const quoteCtas = extractQuoteCtas(html);
  const isMoneyPage = file.startsWith('services/') ||
    /(?:landscaping|hardscaping|outdoor-kitchens|outdoor-lighting|artificial-turf|pergola-shade|landscape-design)\.html$/.test(file) ||
    [
      'services.html',
      'best-landscaper-scottsdale.html',
      'project-planning-checklist.html',
      'landscaping-cost-scottsdale.html',
      'xeriscape-vs-turf-arizona.html',
      'pavers-vs-concrete-arizona.html',
      'outdoor-kitchen-planning-arizona.html',
      'resources.html'
    ].includes(file);
  const intentCtas = quoteCtas.filter((cta) => !isGenericQuoteText(cta.text));

  // 3.10: the shared quote action uses one label everywhere (header, mobile bar), so a money
  // page only needs one in-page button that names the work.
  if (isMoneyPage && quoteCtas.length && intentCtas.length < 1) {
    failures.push(`${file}: money page needs at least one intent-specific quote CTA label`);
  }

  if (isIndexedPage && !/<meta\s+(?:property|name)="og:image"/i.test(html)) {
    failures.push(`${file}: indexed page missing og:image`);
  }

  const ogImagePath = extractMetaImagePath(html, 'og:image');
  if (ogImagePath && !fs.existsSync(path.join(root, ogImagePath))) {
    failures.push(`${file}: og:image points to missing asset ${ogImagePath}`);
  }

  const twitterImagePath = extractMetaImagePath(html, 'twitter:image');
  if (twitterImagePath && !fs.existsSync(path.join(root, twitterImagePath))) {
    failures.push(`${file}: twitter:image points to missing asset ${twitterImagePath}`);
  }

  [...html.matchAll(/<img\b[^>]*>/gi)].forEach((match) => {
    const tag = match[0];
    const src = getAttr(tag, 'src');
    const alt = getAttr(tag, 'alt');
    const width = getAttr(tag, 'width');
    const height = getAttr(tag, 'height');
    const className = getAttr(tag, 'class');
    const isLogo = /nav__logo-img|site-logo/i.test(`${className} ${tag}`);

    if (!src) {
      failures.push(`${file}: image is missing src`);
      return;
    }

    if (!alt) failures.push(`${file}: image ${src} is missing alt text`);
    if (!width || !height) failures.push(`${file}: image ${src} is missing width/height`);
    if (!localAssetExists(src, file)) failures.push(`${file}: image src points to missing asset ${src}`);

    // The homepage hero photo is the first thing on screen, so it loads eagerly with high priority instead of lazily.
    const isHeroPhoto = /\bhero__photo\b/.test(className || '');
    if (isHeroPhoto) {
      if (/loading="lazy"/i.test(tag)) failures.push(`${file}: hero photo ${src} must not be lazy loaded`);
      if (!/fetchpriority="high"/i.test(tag)) failures.push(`${file}: hero photo ${src} is missing fetchpriority="high"`);
    }

    if (!isLogo) {
      if (!isHeroPhoto && !/loading="lazy"/i.test(tag)) failures.push(`${file}: image ${src} is missing loading="lazy"`);
      if (!/decoding="async"/i.test(tag)) failures.push(`${file}: image ${src} is missing decoding="async"`);
    }
  });

  [...html.matchAll(/(?:background-image|--hero-bg(?:-m)?)\s*:\s*url\((['"]?)([^'")]+)\1\)/gi)].forEach((match) => {
    const imagePath = match[2].trim();
    if (!localAssetExists(imagePath, file)) {
      failures.push(`${file}: background image points to missing asset ${imagePath}`);
    }
  });
});

sitemapFiles.forEach((file) => {
  if (!fs.existsSync(path.join(root, file))) {
    failures.push(`sitemap.xml: ${file} listed but file is missing`);
  }
});

mainIndexedPages.forEach((file) => {
  if (!sitemapFileSet.has(file)) {
    failures.push(`${file}: key indexed page missing from sitemap`);
  }
});

// Canonical + schema checks
mainIndexedPages.forEach((file) => {
  const html = read(file);

  if (!/rel="canonical"/i.test(html)) {
    failures.push(`${file}: missing canonical link`);
  }

  if (!/application\/ld\+json/i.test(html)) {
    failures.push(`${file}: missing JSON-LD schema`);
  }
});

// .env.example checks
if (fs.existsSync(envExamplePath)) {
  const envExample = fs.readFileSync(envExamplePath, 'utf8');

  if (/carsonweso@icloud\.com|carson\.elevatemarketing@gmail\.com/i.test(envExample)) {
    failures.push('.env.example: personal email fallback found');
  }
}

// Legacy manifest check
if (fs.existsSync(legacyManifestPath)) {
  failures.push('site.webmanifest: legacy orphan manifest should be removed');
}

// Pricing doc check (warning only — template may not be in a client build)
if (!fs.existsSync(pricingDocPath)) {
  warnings.push('docs/pricing-and-contracts.md not found — create it before cloning for a new client');
}

// site-config.js demo residue warnings (non-blocking — expected on template branch)
const siteConfigPath = path.join(root, 'site-config.js');
if (fs.existsSync(siteConfigPath)) {
  const siteConfig = fs.readFileSync(siteConfigPath, 'utf8');

  if (/thinkgreen@thinkgreenaz\.com/i.test(siteConfig)) {
    warnings.push('site-config.js: contains Mesa Wren demo email — update for client before launch');
  }

  if (/\.netlify\.app/i.test(siteConfig)) {
    failures.push('site-config.js: retired hosting URL found; use the Cloudflare Pages or custom domain URL');
  }
}

// 1.08: no personal mailbox addresses in public files (site config, pages, browser scripts, JSON).
{
  const personalMailbox = /[A-Z0-9._%+-]+@(gmail|yahoo|outlook)\.com/i;
  const publicFiles = ['site-config.js']
    .concat(htmlFiles)
    .concat(fs.readdirSync(root).filter((file) => /\.(js|json)$/.test(file) && file !== 'site-config.js' && file !== 'package-lock.json'));
  publicFiles.forEach((file) => {
    const match = read(file).match(personalMailbox);
    if (match) failures.push(`${file}: personal email address found (${match[1]}.com). Keep owner inboxes in server env vars only.`);
  });
}

// 1.09: inner hero subtitles reserve their lines on tablets (--sub-lines, 701 to 1000px), and on phones
// and desktops (--sub-lines-sm, up to 700px and from 1001px, where the box is the same 20.6em). Both were measured in both fonts with one spare line. This is a tripwire,
// not a measurement: at about 31.5 characters a line on tablets and 40.5 on phones, it flags a subtitle
// that has grown past its reserved lines.
{
  htmlFiles.forEach((file) => {
    const html = read(file);
    const match = html.match(/<p class="inner-hero__sub"[^>]*>([\s\S]*?)<\/p>/);
    if (!match) return;
    const text = match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    [['--sub-lines', 31.5, '768', 'tablet'], ['--sub-lines-sm', 40.5, '390 and 1001', 'phone and desktop']].forEach(([prop, perLine, width, label]) => {
      const reserved = match[0].match(new RegExp(prop + ':\\s*(\\d+)'));
      if (!reserved) {
        failures.push(`${file}: .inner-hero__sub needs ${prop}:N in its style (see styles.css, ${label} inner hero)`);
        return;
      }
      if (Math.ceil(text.length / perLine) > Number(reserved[1])) {
        failures.push(`${file}: hero subtitle (${text.length} characters) may outgrow ${prop}:${reserved[1]}; re-measure at ${width} and raise it`);
      }
    });
  });
}

// Output
if (warnings.length) {
  console.warn('Site quality warnings:');
  warnings.forEach((warning) => console.warn(`  ! ${warning}`));
}

if (failures.length) {
  console.error('Site quality check failed:');
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exit(1);
}

console.log('Site quality check passed.');
