#!/usr/bin/env node
'use strict';

/**
 * Static pages for search engines and AI crawlers. Runs after postbuild-web.js.
 *
 * The app is a client-rendered SPA: every URL serves the same near-empty
 * dist/index.html and React draws the page in the browser. Google renders
 * JavaScript, slowly and partially; most AI crawlers do not render it at all.
 * They saw a page titled "Pawstructions" with no text, and /robots.txt fell
 * through to the SPA and came back as HTML.
 *
 * This script writes, into dist/:
 *   - The public pages (/, /about, /faq, /privacy, /terms, /refunds, /install)
 *     as their own HTML files, each with its own title, description,
 *     canonical URL, Open Graph tags and JSON-LD, and a readable text version
 *     of the page inside #root. React replaces #root on its first render, so
 *     people get the app as before; crawlers get words.
 *   - The blog: /blog/, /blog/<slug>/ and /blog/feed.xml, from the Markdown
 *     in content/blog/. Plain HTML, no app bundle.
 *   - /sitemap.xml, /robots.txt and /llms.txt.
 *
 * Cloudflare Pages serves a real file before the SPA rewrite in _redirects,
 * so /about now gets about.html and /Main/Home still gets the app.
 *
 * A blog post that fails validation is SKIPPED with a warning, never
 * published, and never fails the build: a bad article must not block an app
 * deploy. (An AI refusal once went live as a post on another site; the echo
 * phrases below are that lesson.)
 *
 * Prices come from src/pricing.json, the same file the app reads, so a
 * price change is one edit (after Stripe and the database are changed).
 * The FAQ copy here mirrors FAQScreen.
 *
 * Plain Node plus `marked`. Run via: npm run build:web
 */

const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const PRICING = require('../src/pricing.json');

const PLUS_PRICE = `$${PRICING.plus.month} a month or $${PRICING.plus.year} a year`;
const PRO_PRICE = `$${PRICING.pro.month} a month or $${PRICING.pro.year} a year`;
const PLUS_SHORT = `$${PRICING.plus.month}/month or $${PRICING.plus.year}/year`;
const PRO_SHORT = `$${PRICING.pro.month}/month or $${PRICING.pro.year}/year`;
const TRIPS = PRICING.freeSitterTripsPerYear;
const TRIAL = PRICING.pro.trialDays;
// The one owner pitch, used under every blog post and on the blog index.
// It used to say Plus "adds live check-ins", which free households get on
// their first trips too.
const OWNER_PITCH = `Pawstructions is free for pet owners, live check-ins and photos included on ${TRIPS} trips a year. Plus covers every trip and unlimited fridge cheat sheets for $${PRICING.plus.month} a month.`;

// Posts are drafted by a model before Tim approves them. Raw HTML in the
// Markdown is shown as text, never executed: a stray <script> or onerror=
// must not run on pawstructions.com, where the app's session lives.
marked.use({
  renderer: {
    html({ text }) {
      return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    },
  },
});

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const BLOG_SRC = path.join(ROOT, 'content', 'blog');
const SITE_URL = 'https://pawstructions.com';
const OG_IMAGE = `${SITE_URL}/og-image.png`;
const SIGN_UP = `${SITE_URL}/Auth/SignUp`;
const SIGN_UP_SITTER = `${SITE_URL}/Auth/SignUp?role=sitter`;

const PILLARS = {
  plan: 'Plan the trip',
  leave: 'Leaving them home',
  take: 'Taking them along',
  fix: 'Problems and fixes',
};

// Phrases that mean a model answered the prompt instead of writing the post.
const ECHO_PHRASES = [
  'please provide',
  'as an ai',
  "i'm sorry, but",
  'i cannot help',
  'here is the article',
  "here's the article",
  'lorem ipsum',
];
const MIN_WORDS = 400;

const warnings = [];
const warn = (message) => {
  warnings.push(message);
  console.warn(`[build-site] WARNING: ${message}`);
};
const fail = (message) => {
  console.error(`[build-site] ERROR: ${message}`);
  process.exit(1);
};

// ---------------------------------------------------------------------------
// Helpers

const esc = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// JSON inside <script> must not be able to close the tag.
const jsonLd = (data) =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

const write = (relPath, contents) => {
  const full = path.join(DIST, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
};

const longDate = (iso) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });

const absolute = (url) => (/^https?:\/\//.test(url) ? url : `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`);

// ---------------------------------------------------------------------------
// Shared copy

const ORGANIZATION = {
  '@type': 'Organization',
  '@id': `${SITE_URL}/#organization`,
  name: 'Pawstructions',
  url: SITE_URL,
  logo: `${SITE_URL}/icons/icon-512.png`,
  email: 'support@pawstructions.com',
  sameAs: ['https://www.facebook.com/profile.php?id=1435101523016738', 'https://www.instagram.com/pawstructions/'],
};

const APP = {
  '@type': 'SoftwareApplication',
  '@id': `${SITE_URL}/#app`,
  name: 'Pawstructions',
  url: SITE_URL,
  applicationCategory: 'LifestyleApplication',
  operatingSystem: 'Web, iOS, Android (installable web app)',
  description:
    'Pawstructions turns everything you know about caring for your pets into one guide you can hand to your pet sitter: feeding, medications, vet and emergency contacts, home details and the daily routine.',
  publisher: { '@id': `${SITE_URL}/#organization` },
  offers: [
    { '@type': 'Offer', name: 'Free', price: '0', priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Pawstructions Plus (monthly)', price: '3', priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Pawstructions Plus (yearly)', price: '24', priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Pro for independent sitters (monthly)', price: '9', priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Pro for independent sitters (yearly)', price: '79', priceCurrency: 'USD' },
  ],
};

const FAQ = [
  [
    'What is Pawstructions for?',
    'Everything you know about looking after your pets lives in your head. Pawstructions gets it into one guide you can hand to whoever is looking after them next: a sitter, a neighbor, your mother.',
  ],
  [
    'Do I need to install anything?',
    'No. It runs in any modern browser at pawstructions.com. You can add it to a phone home screen so it opens like an app, with no app store involved.',
  ],
  [
    'Does my sitter need an account?',
    'Not to read a guide. A share link opens in any browser with no sign-up. An account is only needed for the sitter side: their own client list and ticking off tasks as they go.',
  ],
  [
    'Is it free for pet owners?',
    `Yes. Unlimited pets, unlimited guides, share links, PDF export, home details and household sharing are free with no limit. Free households also get the live sitter features (a sitter account, the Today checklist, check-ins, photos and visit history) for ${TRIPS} trips each calendar year, and one free AI cheat sheet per guide, marked PREVIEW.`,
  ],
  [
    'What does Pawstructions Plus cost?',
    `Plus is ${PLUS_PRICE} for the whole household. It adds unlimited trips with live sitter features and unlimited AI cheat sheets with no watermark. There is no free trial because the free tier is the trial. Cancel any time.`,
  ],
  [
    'Do friends and family who sit for me pay anything?',
    'No. A sitter you invite is always free, with no limit, and is never asked to pay.',
  ],
  [
    'What is Pro for sitters?',
    `Pro is for independent sitters who bring in their own clients: ${PRO_PRICE} after a ${TRIAL}-day free trial. Cancel during the trial and you are never charged.`,
  ],
  [
    'Does the AI see my door codes?',
    'No. Cheat sheets are generated with placeholders in place of sensitive values, and the real values are filled in afterwards on your device.',
  ],
];

const PRICING_HTML = `
<div class="plans">
  <div class="plan">
    <h3>Free</h3>
    <p class="price">$0, for good</p>
    <ul>
      <li>Unlimited pets and care guides</li>
      <li>Share links your sitter opens with no account</li>
      <li>PDF export and household sharing</li>
      <li>Live sitter features for ${TRIPS} trips a year</li>
    </ul>
    <a class="btn" href="${SIGN_UP}">Start free</a>
  </div>
  <div class="plan plan-featured">
    <h3>Plus</h3>
    <p class="price">${PLUS_SHORT}</p>
    <ul>
      <li>Everything in Free, for the whole household</li>
      <li>Unlimited trips with live check-ins, photos and the Today checklist</li>
      <li>Unlimited AI cheat sheets for the fridge, no watermark</li>
    </ul>
    <a class="btn btn-primary" href="${SIGN_UP}">Start free</a>
  </div>
  <div class="plan">
    <h3>Pro, for sitters</h3>
    <p class="price">${TRIAL} days free, then ${PRO_SHORT}</p>
    <ul>
      <li>Your whole client list in one place</li>
      <li>Every client's guide, routine and vet details on your phone</li>
      <li>Friends-and-family sitters never pay</li>
    </ul>
    <a class="btn" href="${SIGN_UP_SITTER}">Try Pro free</a>
  </div>
</div>`;

// ---------------------------------------------------------------------------
// Styles. One sheet, inlined, shared by the blog and the crawler text.

// Fonts are served from our own domain (public/fonts), not Google Fonts. The
// @font-face rules are inlined from public/fonts/fonts.css so the browser
// knows the files before it parses any stylesheet, and the two faces every
// page uses first (body text, the H1) are preloaded.
const FONT_FACES = fs
  .readFileSync(path.join(__dirname, '..', 'public', 'fonts', 'fonts.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .trim();
const FONTS =
  '<link rel="preload" href="/fonts/source-sans-3-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>' +
  '<link rel="preload" href="/fonts/nunito-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin>' +
  `<style>${FONT_FACES}</style>`;

const CSS = `
:root{--navy:#1E3A5F;--teal:#3C6779;--teal-light:#5B95A8;--cream:#FAF6EA;--cream-deep:#F5EDD6;--paper:#FEFDF9;--ink:#243447;--muted:#5C6B7A;--line:#E8DFC6}
.pp *{box-sizing:border-box}
.pp{font-family:'Source Sans 3',system-ui,-apple-system,sans-serif;color:var(--ink);background:var(--cream);line-height:1.65;font-size:18px;margin:0}
.pp a{color:var(--teal)}
.pp h1,.pp h2,.pp h3{font-family:Nunito,system-ui,sans-serif;color:var(--navy);line-height:1.2;text-wrap:balance}
.pp p,.pp li{text-wrap:pretty}
.pp h1{font-size:clamp(30px,5vw,44px);margin:.2em 0 .4em}
.pp h2{font-size:26px;margin:1.6em 0 .5em}
.pp h3{font-size:20px;margin:1.3em 0 .4em}
.pp-wrap{max-width:760px;margin:0 auto;padding:0 20px}
.pp-wide{max-width:1100px;margin:0 auto;padding:0 20px}
.pp-head{background:var(--paper);border-bottom:1px solid var(--line)}
.pp-head .pp-wide{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:64px}
.pp-logo{display:flex;align-items:center;gap:10px;text-decoration:none;font-family:Nunito,sans-serif;font-weight:800;font-size:24px}
.pp-logo .a{color:var(--navy)}.pp-logo .b{color:var(--teal-light)}
.pp-nav{display:flex;align-items:center;gap:18px;font-weight:600}
.pp-nav a{text-decoration:none;color:var(--navy)}
.btn{display:inline-block;padding:11px 20px;border-radius:8px;border:2px solid var(--navy);color:var(--navy)!important;text-decoration:none;font-weight:600;font-size:16px;text-align:center}
.pp-head .btn{white-space:nowrap}
.btn-primary{background:var(--navy);color:#fff!important}
.pp-meta{color:var(--muted);font-size:15px}
.pp-pill{display:inline-block;background:var(--cream-deep);color:var(--navy);border-radius:999px;padding:2px 12px;font-size:14px;font-weight:600;text-decoration:none}
.pp-hero-img{width:100%;height:auto;border-radius:16px;margin:12px 0 24px;display:block}
.pp-article img{max-width:100%;height:auto;border-radius:12px}
.pp-article blockquote{border:1px solid var(--line);margin:1.2em 0;padding:.7em 1.1em;background:var(--paper);border-radius:12px}
.pp-article li{margin:.3em 0}
.pp-article>p,.pp-article>ul,.pp-article>ol,.pp-article>blockquote,.pp-article>h2,.pp-article>h3{max-width:68ch}
.pp-cta{border-top:1px solid var(--line);padding:32px 0 0;margin:48px 0}
.pp-cta>p{margin-top:0;max-width:65ch}
.plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-top:20px}
.plan{background:var(--cream);border:1px solid var(--line);border-radius:16px;padding:18px;display:flex;flex-direction:column}
.plan h3{margin:0 0 4px}
.plan ul{padding-left:20px;margin:10px 0 16px;font-size:16px;flex:1}
.plan .price{font-weight:600;color:var(--teal);margin:0}
.plan-featured{border:2px solid var(--navy);background:#fff}
.pp-disclosure{font-size:15px;color:var(--muted);background:var(--cream-deep);border-radius:10px;padding:10px 14px}
.pp-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px;margin:20px 0 40px}
.pp-card{background:var(--paper);border:1px solid var(--line);border-radius:16px;overflow:hidden;text-decoration:none;color:inherit;display:flex;flex-direction:column}
.pp-card img{width:100%;height:auto;aspect-ratio:1200/630;object-fit:cover;display:block}
.pp-card div{padding:16px 18px 20px}
.pp-card h3{margin:.4em 0 .3em;font-size:21px}
.pp-card p{margin:0;color:var(--muted);font-size:16px}
.pp-foot{border-top:1px solid var(--line);margin-top:56px;padding:28px 0 40px;font-size:15px;color:var(--muted)}
.pp-foot a{color:var(--muted);margin-right:16px;display:inline-block;margin-bottom:6px}
.pp-foot p{overflow-wrap:anywhere}
@media (max-width:600px){.pp-nav .hide-qa{display:none}}
@media (max-width:560px){.pp{font-size:17px}.pp-nav{gap:12px}.pp-head .btn{padding:8px 14px;font-size:15px}.pp-logo{font-size:21px}}
@media (max-width:480px){.pp-nav .hide-blog{display:none}}
@media (max-width:420px){.pp-nav{gap:10px}.pp-head .btn{padding:8px 12px}.pp-logo{font-size:18px;gap:8px}}
.pp-nav a{white-space:nowrap}
`;

const LOGO_SVG =
  '<svg aria-hidden="true" width="26" height="33" viewBox="128 96 288 368"><path d="M176 416 V144 H268 A96 96 0 0 1 268 336 H176" fill="none" stroke="#1E3A5F" stroke-width="64" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(203 175) scale(1.3)" fill="#5B95A8"><ellipse cx="50" cy="66" rx="22" ry="17"/><ellipse cx="27" cy="42" rx="8.5" ry="12" transform="rotate(-22 27 42)"/><ellipse cx="73" cy="42" rx="8.5" ry="12" transform="rotate(22 73 42)"/><ellipse cx="41" cy="28" rx="9" ry="13" transform="rotate(-7 41 28)"/><ellipse cx="59" cy="28" rx="9" ry="13" transform="rotate(7 59 28)"/></g></svg>';

const HEADER = `
<header class="pp-head"><div class="pp-wide">
  <a class="pp-logo" href="/">${LOGO_SVG}<span><span class="a">Paw</span><span class="b">structions</span></span></a>
  <nav class="pp-nav"><a class="hide-blog" href="/blog/">Blog</a><a class="hide-qa" href="/faq">Q&amp;A</a><a href="${SITE_URL}/Auth/Login">Sign in</a><a class="btn btn-primary" href="${SIGN_UP}">Start free</a></nav>
</div></header>`;

const FOOTER = `
<footer class="pp-foot"><div class="pp-wide">
  <p><a href="/">Home</a><a href="/blog/">Blog</a><a href="/about">About Us</a><a href="/faq">Q&amp;A</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/refunds">Refunds</a><a href="/install">Install the app</a></p>
  <p>Pawstructions: everything anyone needs to know to care for your pet while you're away. Questions: <a href="mailto:support@pawstructions.com">support@pawstructions.com</a></p>
</div></footer>`;

// ---------------------------------------------------------------------------
// Public app pages

// index.html is overwritten below, so the untouched export is kept outside
// dist/ for re-runs (node scripts/build-site.js on its own, e.g. after editing
// a post).
const SHELL_CACHE = path.join(ROOT, 'node_modules', '.cache', 'pawstructions-app-shell.html');
if (!fs.existsSync(path.join(DIST, 'index.html'))) fail('dist/index.html not found; run the web export first.');
let SHELL = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
if (SHELL.includes('<div id="root"></div>')) {
  fs.mkdirSync(path.dirname(SHELL_CACHE), { recursive: true });
  fs.writeFileSync(SHELL_CACHE, SHELL);
} else if (fs.existsSync(SHELL_CACHE)) {
  SHELL = fs.readFileSync(SHELL_CACHE, 'utf8');
}
if (!SHELL.includes('<div id="root"></div>')) fail('dist/index.html has no empty #root; unexpected export output.');
if (!SHELL.includes('<title>Pawstructions</title>')) fail('dist/index.html title changed; update build-site.js.');

const socialTags = ({ title, description, url, image = OG_IMAGE, type = 'website' }) =>
  [
    `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:site_name" content="Pawstructions">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
  ].join('\n');

const HOME_TEXT = `
<h1>Pet care instructions your sitter will love</h1>
<p>Pawstructions turns everything you know about looking after your pets into one guide you can hand to whoever is looking after them next: a pet sitter, a neighbor, a dog walker, your mother.</p>
<h2>How it works</h2>
<ol>
  <li><strong>Add your pets.</strong> Feeding schedules, medications, vet details, quirks and care notes.</li>
  <li><strong>Add your home and trip.</strong> Emergency contacts, house details and the daily routine.</li>
  <li><strong>Share it.</strong> Send a link, a PDF or a printed cheat sheet. Your sitter needs no account, and it works offline.</li>
</ol>
<p>Sitters can tick off the daily checklist, post check-ins and photos, and keep every client's guide in one place.</p>
<h2>Pricing</h2>
${PRICING_HTML}
<p><a href="/blog/">Read the Pawstructions blog</a> for travel planning, pet sitter checklists and fixes for the things that go wrong while you're away.</p>`;

const FAQ_TEXT = `
<h1>Questions and answers</h1>
${FAQ.map(([q, a]) => `<h2>${esc(q)}</h2><p>${esc(a)}</p>`).join('\n')}`;

const PAGES = [
  {
    file: 'index.html',
    url: `${SITE_URL}/`,
    title: 'Pawstructions: pet care instructions for your sitter',
    description:
      'Build one care guide for your pets (feeding, medications, vet and emergency contacts, daily routine) and share it with your pet sitter by link or PDF. Free for pet owners.',
    text: HOME_TEXT,
    ld: [ORGANIZATION, APP, { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, name: 'Pawstructions', url: SITE_URL, publisher: { '@id': `${SITE_URL}/#organization` } }],
  },
  {
    file: 'about.html',
    url: `${SITE_URL}/about`,
    title: 'About Pawstructions',
    description:
      'Pawstructions is an independent pet-care app built by a small family team. What it does, what it costs, and who runs it.',
    text: `<h1>About Pawstructions</h1>
<p>Pawstructions turns everything you know about looking after your pets into one guide you can hand to whoever is looking after them next. Send it as a link your sitter opens in any browser with no account, or print it as a PDF and leave it on the counter. It runs in every modern browser and installs to a phone home screen with no app store involved.</p>
<h2>What it costs</h2>${PRICING_HTML}
<h2>Who runs it</h2><p>Pawstructions is an independent product built and run by a small family team. Contact: <a href="mailto:support@pawstructions.com">support@pawstructions.com</a>.</p>`,
    ld: [ORGANIZATION],
  },
  {
    file: 'faq.html',
    url: `${SITE_URL}/faq`,
    title: 'Pawstructions questions and answers',
    description: 'Is Pawstructions free? Does my sitter need an account? What do Plus and Pro cost? Answers to the common questions.',
    text: FAQ_TEXT,
    ld: [
      {
        '@type': 'FAQPage',
        mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
      },
    ],
  },
  {
    file: 'privacy.html',
    url: `${SITE_URL}/privacy`,
    title: 'Privacy policy | Pawstructions',
    description: 'How Pawstructions handles your information: household separation enforced by the database, masked door codes, and no data sold.',
    text: `<h1>Privacy policy</h1><p>Your household's information is visible to your household and to anyone you deliberately share with. Household separation is enforced by the database itself. Door codes and WiFi passwords are masked, never sent to the AI, and your data is never sold. The full policy loads in the app on this page.</p>`,
  },
  {
    file: 'terms.html',
    url: `${SITE_URL}/terms`,
    title: 'Terms of service | Pawstructions',
    description: 'The terms of service for Pawstructions, the pet care guide app for owners and sitters.',
    text: `<h1>Terms of service</h1><p>The terms that apply when you use Pawstructions. The full text loads in the app on this page.</p>`,
  },
  {
    file: 'refunds.html',
    url: `${SITE_URL}/refunds`,
    title: 'Refund policy | Pawstructions',
    description: 'How refunds work for Pawstructions Plus and Pro subscriptions.',
    text: `<h1>Refund policy</h1><p>How refunds work for Pawstructions Plus and Pro subscriptions. The full policy loads in the app on this page. Questions: <a href="mailto:support@pawstructions.com">support@pawstructions.com</a>.</p>`,
  },
  {
    file: 'install.html',
    url: `${SITE_URL}/install`,
    title: 'Install Pawstructions on your phone',
    description: 'Add Pawstructions to your iPhone or Android home screen so it opens like an app, with no app store needed.',
    text: `<h1>Install Pawstructions</h1><p>Pawstructions runs in any modern browser. Add it to your phone's home screen and it opens like an app, with no app store involved: on iPhone, tap Share then Add to Home Screen; on Android, tap the menu then Install app.</p>`,
  },
];

// The crawler text sits inside #root until React mounts and replaces it.
//
// index.html is also the SPA fallback for every app route (public/_redirects),
// so a signed-in user reloading /Main/Pets would see the home-page text flash
// past. The inline script hides it on any path other than the page it was
// written for; same rule for every visitor, crawler or not.
const hideOffPage = (file) => {
  const own = file === 'index.html' ? '/' : `/${file.replace(/\.html$/, '')}`;
  return `<script>if(location.pathname.replace(/\\/$/,'')!=='${own}'.replace(/\\/$/,''))document.documentElement.className+=' pp-app'</script>`;
};
const STATIC_CSS = `<style>.pp-app .pp-static{display:none}.pp-static{height:100%;overflow:auto}.pp-static .pp-wrap{padding-top:24px;padding-bottom:40px}${CSS}</style>`;

for (const page of PAGES) {
  const ld = page.ld ? jsonLd({ '@context': 'https://schema.org', '@graph': page.ld }) : '';
  let html = SHELL.replace('<title>Pawstructions</title>', `<title>${esc(page.title)}</title>`)
    .replace(/<meta name="description"[^>]*>/i, '')
    .replace(
      '</head>',
      `<meta name="description" content="${esc(page.description)}">\n${socialTags(page)}\n${ld}\n${hideOffPage(page.file)}\n${FONTS}\n${STATIC_CSS}\n</head>`
    )
    .replace('<div id="root"></div>', `<div id="root"><div class="pp pp-static"><main class="pp-wrap">${page.text}</main></div></div>`);
  write(page.file, html);
}

// ---------------------------------------------------------------------------
// Blog

function parseFrontmatter(raw, file) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return null;
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!kv) continue;
    let value = kv[2].trim();
    if (/^\[.*\]$/.test(value)) {
      value = value
        .slice(1, -1)
        .split(',')
        .map((item) => item.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    } else {
      value = value.replace(/^["'](.*)["']$/, '$1');
      if (value === 'true') value = true;
      else if (value === 'false') value = false;
    }
    data[kv[1]] = value;
  }
  return { data, body: match[2], file };
}

function loadPosts() {
  if (!fs.existsSync(BLOG_SRC)) return [];
  const today = new Date().toISOString().slice(0, 10);
  const posts = [];
  for (const name of fs.readdirSync(BLOG_SRC).filter((n) => n.endsWith('.md')).sort()) {
    const slug = name.replace(/\.md$/, '');
    const parsed = parseFrontmatter(fs.readFileSync(path.join(BLOG_SRC, name), 'utf8'), name);
    if (!parsed) {
      warn(`${name}: no frontmatter; skipped.`);
      continue;
    }
    const { data, body } = parsed;
    const problems = [];
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) problems.push('file name must be lowercase-words-with-dashes');
    if (!data.title) problems.push('missing title');
    if (!data.description) problems.push('missing description');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date || '')) problems.push('date must be YYYY-MM-DD');
    if (!PILLARS[data.pillar]) problems.push(`pillar must be one of ${Object.keys(PILLARS).join(', ')}`);
    if (data.image && !data.imageAlt) problems.push('image needs imageAlt');
    const words = body.split(/\s+/).filter(Boolean).length;
    if (words < MIN_WORDS) problems.push(`only ${words} words (minimum ${MIN_WORDS})`);
    const lower = body.toLowerCase();
    const echo = ECHO_PHRASES.find((phrase) => lower.includes(phrase));
    if (echo) problems.push(`contains "${echo}", which reads like a model reply, not an article`);
    if (problems.length) {
      warn(`${name}: ${problems.join('; ')}. Skipped.`);
      continue;
    }
    if (data.draft === true) continue;
    if (data.date > today) continue; // goes live on the first build on or after its date
    posts.push({
      slug,
      ...data,
      tags: Array.isArray(data.tags) ? data.tags : [],
      updated: /^\d{4}-\d{2}-\d{2}$/.test(data.updated || '') ? data.updated : data.date,
      words,
      minutes: Math.max(1, Math.round(words / 230)),
      html: marked.parse(body),
      url: `${SITE_URL}/blog/${slug}/`,
    });
  }
  return posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.slug.localeCompare(b.slug)));
}

const posts = loadPosts();

const ctaFor = (post) => {
  if (post.cta === 'pro') {
    return `<div class="pp-cta"><h2>Run your pet sitting business from one app</h2>
<p>Pawstructions Pro keeps every client's care guide, daily routine, medications and vet details on your phone, with check-ins and photos that reassure owners. Try it free for ${TRIAL} days. Friends-and-family sitters never pay.</p>${PRICING_HTML}</div>`;
  }
  return `<div class="pp-cta"><h2>Put it all in one guide your sitter can't lose</h2>
<p>Everything in this article belongs in one place your sitter can open on their phone: feeding, medications, the vet, the door code, the quirks only you know. ${OWNER_PITCH}</p>${PRICING_HTML}</div>`;
};

const pageShell = ({ title, description, url, image, type, ld, body }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${socialTags({ title, description, url, image, type })}
<link rel="alternate" type="application/rss+xml" title="Pawstructions blog" href="${SITE_URL}/blog/feed.xml">
<link rel="icon" href="/favicon.ico">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png">
<meta name="theme-color" content="#1E3A5F">
${FONTS}
<style>${CSS}</style>
${jsonLd({ '@context': 'https://schema.org', '@graph': ld })}
</head>
<body class="pp">
${HEADER}
${body}
${FOOTER}
</body>
</html>
`;

const card = (post) => `<a class="pp-card" href="/blog/${post.slug}/">
  <img src="${esc(post.image || '/og-image.png')}" alt="${esc(post.image ? post.imageAlt : '')}" loading="lazy" width="1200" height="630">
  <div><span class="pp-pill">${esc(PILLARS[post.pillar])}</span><h3>${esc(post.title)}</h3><p>${esc(post.description)}</p></div>
</a>`;

for (const post of posts) {
  const related = posts.filter((p) => p.slug !== post.slug && p.pillar === post.pillar).slice(0, 3);
  const more = related.length ? related : posts.filter((p) => p.slug !== post.slug).slice(0, 3);
  const image = post.image ? absolute(post.image) : OG_IMAGE;
  const body = `<main class="pp-wrap pp-article">
<p style="margin-top:28px"><a class="pp-pill" href="/blog/#${post.pillar}">${esc(PILLARS[post.pillar])}</a></p>
<h1>${esc(post.title)}</h1>
<p class="pp-meta">${longDate(post.date)} · ${post.minutes} min read</p>
${post.affiliate ? '<p class="pp-disclosure">Some links in this article are affiliate links. If you buy through them, Pawstructions may earn a commission at no extra cost to you.</p>' : ''}
${post.image ? `<img class="pp-hero-img" src="${esc(post.image)}" alt="${esc(post.imageAlt)}" width="1200" height="630">` : ''}
${post.html}
${ctaFor(post)}
${more.length ? `<h2>Keep reading</h2><div class="pp-cards">${more.map(card).join('\n')}</div>` : ''}
</main>`;
  write(
    `blog/${post.slug}/index.html`,
    pageShell({
      title: `${post.title} | Pawstructions`,
      description: post.description,
      url: post.url,
      image,
      type: 'article',
      body,
      ld: [
        ORGANIZATION,
        {
          '@type': 'BlogPosting',
          headline: post.title,
          description: post.description,
          image,
          datePublished: post.date,
          dateModified: post.updated,
          wordCount: post.words,
          articleSection: PILLARS[post.pillar],
          keywords: post.tags.join(', '),
          mainEntityOfPage: post.url,
          author: { '@id': `${SITE_URL}/#organization` },
          publisher: { '@id': `${SITE_URL}/#organization` },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
            { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE_URL}/blog/` },
            { '@type': 'ListItem', position: 3, name: post.title, item: post.url },
          ],
        },
      ],
    })
  );
}

// Jump links to the pillar sections, only for pillars that have posts (the
// others pointed at sections that are not on the page), and only once there
// are two or more: a single pill jumps to the section right below it.
const pillarPills = () => {
  const live = Object.entries(PILLARS).filter(([key]) => posts.some((p) => p.pillar === key));
  return live.length < 2 ? '' : `<p>${live.map(([key, label]) => `<a class="pp-pill" href="#${key}">${esc(label)}</a>`).join(' ')}</p>`;
};

// Blog index: newest first, then a section per pillar for the in-page links.
// "Latest" only appears once there are more posts than it shows. Below that it
// listed every post, and the pillar sections listed every post again, so a
// two-post blog showed four cards.
const LATEST = 6;
const sections = Object.entries(PILLARS)
  .map(([key, label]) => {
    const inPillar = posts.filter((p) => p.pillar === key);
    return inPillar.length ? `<h2 id="${key}">${esc(label)}</h2><div class="pp-cards">${inPillar.map(card).join('\n')}</div>` : '';
  })
  .join('\n');

write(
  'blog/index.html',
  pageShell({
    title: 'The Pawstructions blog: travel with pets, or leave them in good hands',
    description:
      'Practical guides for pet owners who travel: planning the trip, choosing and briefing a pet sitter, pet-friendly hotels and rentals, and fixes for what goes wrong.',
    url: `${SITE_URL}/blog/`,
    type: 'website',
    ld: [
      ORGANIZATION,
      { '@type': 'Blog', name: 'The Pawstructions blog', url: `${SITE_URL}/blog/`, publisher: { '@id': `${SITE_URL}/#organization` } },
    ],
    body: `<main class="pp-wide">
<h1 style="margin-top:32px">Travel with pets, or leave them in good hands</h1>
<p class="pp-meta" style="max-width:700px">Planning the trip, briefing the sitter, finding pet-friendly places to stay, and fixing what goes wrong while you're away.</p>
${pillarPills()}
${!posts.length ? '<p>The first articles are on their way.</p>' : posts.length > LATEST ? `<h2>Latest</h2><div class="pp-cards">${posts.slice(0, LATEST).map(card).join('\n')}</div>${sections}` : sections}
<div class="pp-cta"><h2>One guide for everything your sitter needs</h2><p>${OWNER_PITCH}</p>${PRICING_HTML}</div>
</main>`,
  })
);

// RSS
const rfc822 = (iso) => new Date(`${iso}T12:00:00Z`).toUTCString();
write(
  'blog/feed.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>The Pawstructions blog</title>
<link>${SITE_URL}/blog/</link>
<atom:link href="${SITE_URL}/blog/feed.xml" rel="self" type="application/rss+xml"/>
<description>Travel with pets, or leave them in good hands.</description>
<language>en-us</language>
${posts
  .slice(0, 30)
  .map(
    (p) => `<item><title>${esc(p.title)}</title><link>${p.url}</link><guid isPermaLink="true">${p.url}</guid><pubDate>${rfc822(p.date)}</pubDate><description>${esc(p.description)}</description></item>`
  )
  .join('\n')}
</channel>
</rss>
`
);

// ---------------------------------------------------------------------------
// Sitemap, robots, llms.txt

const newest = posts[0] ? posts[0].updated : null;
const urls = [
  ...PAGES.map((p) => ({ loc: p.url })),
  { loc: `${SITE_URL}/blog/`, lastmod: newest },
  ...posts.map((p) => ({ loc: p.url, lastmod: p.updated })),
];
write(
  'sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `<url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`
);

// Search and AI crawlers are welcome. Private share links are kept out. App
// routes (/Main, /Auth) stay crawlable on purpose: the app moves / to
// /Auth/Landing in the browser, and blocking the page a crawler lands on
// would hide the home page. They carry index.html's canonical (/) instead.
write(
  'robots.txt',
  `# Pawstructions. Search engines and AI assistants are welcome to read and cite
# the public pages and the blog.
User-agent: *
Allow: /
Disallow: /share/
Disallow: /blog-review

Sitemap: ${SITE_URL}/sitemap.xml
`
);

write(
  'llms.txt',
  `# Pawstructions

> Pawstructions is a pet-care app. Owners build one care guide for their pets (feeding schedules, medications, vet and emergency contacts, home details, the daily routine) and share it with whoever looks after them by link, PDF or printed cheat sheet. Sitters can follow a daily checklist, post check-ins and photos, and keep every client's guide in one place. It runs in any browser at ${SITE_URL} and installs to a phone home screen.

## Pricing (USD)

- Free for pet owners: unlimited pets, guides, share links (no sitter account needed), PDF export and household sharing; live sitter features for ${TRIPS} trips a year; one AI cheat sheet per guide, watermarked PREVIEW.
- Pawstructions Plus: ${PLUS_SHORT} per household. Unlimited trips with live sitter features and unlimited AI cheat sheets with no watermark.
- Pro for independent sitters: ${TRIAL}-day free trial, then ${PRO_SHORT}. Friends and family invited by an owner are always free.

## Pages

- [Home](${SITE_URL}/): what Pawstructions does
- [About](${SITE_URL}/about): who runs it and what it costs
- [FAQ](${SITE_URL}/faq): common questions
- [Blog](${SITE_URL}/blog/): travel with pets, pet sitters, and fixes for common problems
- [Privacy](${SITE_URL}/privacy), [Terms](${SITE_URL}/terms), [Refunds](${SITE_URL}/refunds)

## Blog posts

${posts.length ? posts.map((p) => `- [${p.title}](${p.url}): ${p.description}`).join('\n') : '- (none yet)'}

## Contact

support@pawstructions.com
`
);

console.log(
  `[build-site] Wrote ${PAGES.length} public pages, ${posts.length} blog post(s), sitemap.xml, robots.txt, llms.txt` +
    (warnings.length ? ` (${warnings.length} warning(s))` : '')
);
