const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');

const publicFiles = [
  '404.html',
  'about.html',
  'ahwatukee-landscape-design.html',
  'arcadia-landscaping.html',
  'best-landscaper-scottsdale.html',
  'cave-creek-landscaping.html',
  'chandler-landscaping.html',
  'contact.html',
  'cookie-policy.html',
  'cost-calculator.html',
  'faq.html',
  'financing.html',
  'fonts.css',
  'fonts.min.css',
  'fonts-home.css',
  'fonts-home.min.css',
  'fonts-late.css',
  'fonts-late.min.css',
  'fountain-hills-landscaping.html',
  'free-consultation.html',
  'gilbert-landscaping.html',
  'glendale-hardscaping.html',
  'google-reviews.json',
  'google-form-intake-generator.txt',
  'index.html',
  'landscaping-cost-scottsdale.html',
  'llms-full.txt',
  'llms.txt',
  'manifest.json',
  'mesa-artificial-turf.html',
  'mesa-landscaping.html',
  'north-phoenix-outdoor-lighting.html',
  'outdoor-kitchen-planning-arizona.html',
  'pages.css',
  'pages.min.css',
  'paradise-valley-landscaping.html',
  'paradise-valley-outdoor-lighting.html',
  'pavers-vs-concrete-arizona.html',
  'peoria-artificial-turf.html',
  'phoenix-landscaping.html',
  'phoenix-outdoor-kitchens.html',
  'portfolio.css',
  'portfolio.html',
  'portfolio.js',
  'portfolio.min.css',
  'portfolio.min.js',
  'privacy-policy.html',
  'process.html',
  'project-planning-checklist.html',
  'projects-data.js',
  'projects-data.min.js',
  'resources.html',
  'reviews.html',
  'robots.txt',
  'scottsdale-hardscaping.html',
  'scottsdale-landscaping.html',
  'script.js',
  'script.min.js',
  'search.html',
  'services-data.js',
  'services-data.min.js',
  'services.css',
  'services.html',
  'services.js',
  'services.min.css',
  'services.min.js',
  'site-config.js',
  'sitemap.xml',
  'styles.css',
  'styles.min.css',
  'tempe-landscaping.html',
  'tempe-pergola-shade.html',
  'terms-of-service.html',
  'thank-you.html',
  'warranty.html',
  'xeriscape-vs-turf-arizona.html',
  'yard-maintenance.html'
];

const publicDirs = ['.well-known', 'downloads', 'email-assets', 'fonts', 'img', 'services'];

function copyFile(relativePath) {
  const source = path.join(root, relativePath);
  const target = path.join(dist, relativePath);
  if (!fs.existsSync(source)) {
    throw new Error(`Missing public file: ${relativePath}`);
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}

function copyDir(relativePath) {
  const source = path.join(root, relativePath);
  const target = path.join(dist, relativePath);
  if (!fs.existsSync(source)) {
    throw new Error(`Missing public directory: ${relativePath}`);
  }
  fs.cpSync(source, target, {
    recursive: true,
    filter: (entry) => !entry.includes(`${path.sep}.DS_Store`)
  });
}

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

publicFiles.forEach(copyFile);
publicDirs.forEach(copyDir);

const headers = [
  '/*',
  '  X-Robots-Tag: noindex, nofollow',
  '  Strict-Transport-Security: max-age=31536000; includeSubDomains; preload',
  "  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https:; connect-src 'self' https://www.google-analytics.com https://region1.google-analytics.com https://analytics.google.com https://region1.analytics.google.com; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests",
  '  X-Frame-Options: DENY',
  '  X-XSS-Protection: 1; mode=block',
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: strict-origin-when-cross-origin',
  '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()',
  '  Cross-Origin-Opener-Policy: same-origin',
  '  Cross-Origin-Resource-Policy: same-origin',
  '',
  '/*.min.css',
  '  Cache-Control: public, max-age=604800, must-revalidate',
  '',
  '/*.min.js',
  '  Cache-Control: public, max-age=604800, must-revalidate',
  '',
  '/search.html',
  '  X-Robots-Tag: noindex, follow',
  '',
  '/thank-you.html',
  '  X-Robots-Tag: noindex, follow',
  '',
  '/404.html',
  '  X-Robots-Tag: noindex, nofollow',
  '',
  '/downloads/project-planning-checklist-print.html',
  '  X-Robots-Tag: noindex, follow',
  '',
  '/fonts/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  // Images are embedded by email clients (Apple Mail enforces CORP). Detach the
  // site-wide same-origin CORP so exactly one value (cross-origin) is sent.
  '/img/*',
  '  ! Cross-Origin-Resource-Policy',
  '  Cache-Control: public, max-age=604800',
  '  Cross-Origin-Resource-Policy: cross-origin',
  '',
  '/email-assets/*',
  '  ! Cross-Origin-Resource-Policy',
  '  Cache-Control: public, max-age=604800',
  '  Cross-Origin-Resource-Policy: cross-origin',
  ''
].join('\n');

fs.writeFileSync(path.join(dist, '_headers'), headers);

const redirects = [
  '/favicon.ico /img/favicon-32.png 200',
  ''
].join('\n');

fs.writeFileSync(path.join(dist, '_redirects'), redirects);

console.log(`Cloudflare Pages build ready: ${path.relative(root, dist)}`);
