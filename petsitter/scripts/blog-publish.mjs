#!/usr/bin/env node
/**
 * Publishes the oldest approved blog draft. Run by .github/workflows/blog.yml
 * on Tuesday and Friday mornings; does nothing when nothing is approved.
 *
 *   1. Asks the blog-pipeline Edge Function for the next approved draft.
 *   2. Writes content/blog/<slug>.md and renders its banner into
 *      public/blog/images/<slug>.png.
 *   3. Renders the Facebook images (not committed; they're emailed).
 *   4. Commits and pushes, which makes Cloudflare Pages rebuild the site.
 *   5. Tells the function it's published, which emails the Facebook posts,
 *      images attached, for Tim to schedule in Meta Business Suite.
 *
 * Images are HTML templates screenshotted by headless Chrome, the same way
 * the brand's cover and share images were made. Pawstructions' Meta app
 * can't post on its own until business verification is done, so posting
 * stays a human step for now.
 *
 * Env: CRON_SECRET (same value as the Edge Function secret), CHROME (path
 * to Chrome; the GitHub runner has google-chrome). Plain Node, no deps.
 *
 * Preview without publishing: DRY_RUN=<draft.json> renders the banner and
 * Facebook images for that draft into a temp folder and prints where. No
 * function call, no files in the repo, no commit.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENDPOINT = 'https://hitivpxzlajymxwtzmam.supabase.co/functions/v1/blog-pipeline';
const SITE = 'https://pawstructions.com';
const CHROME = process.env.CHROME || 'google-chrome';
const SECRET = process.env.CRON_SECRET;

const PILLARS = {
  plan: 'Plan the trip',
  leave: 'Leaving them home',
  take: 'Taking them along',
  fix: 'Problems and fixes',
};

const DRY_RUN = process.env.DRY_RUN;

if (!SECRET && !DRY_RUN) {
  console.error('CRON_SECRET is not set');
  process.exit(1);
}

async function call(body) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-cron-secret': SECRET },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${body.action} -> HTTP ${res.status} ${JSON.stringify(data)}`);
  return data;
}

const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Frontmatter values are single lines; build-site.js strips one pair of
// wrapping quotes, so a title that happens to be quoted survives too.
const fm = (value) => String(value ?? '').replace(/[\r\n]+/g, ' ').trim();

// ---------------------------------------------------------------------------
// Image templates

// The brand faces from public/fonts (the site serves the same files),
// embedded as data URIs: the cards render from a file:// page, where Chrome
// will not load a font from another file, and nothing here should depend on
// Google Fonts being reachable.
const fontFace = (family, weight, file) =>
  `@font-face{font-family:'${family}';font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${fs
    .readFileSync(path.join(ROOT, 'public', 'fonts', file))
    .toString('base64')}) format('woff2')}`;
const FONTS = `<style>${[
  fontFace('Nunito', 800, 'nunito-latin-800-normal.woff2'),
  fontFace('Source Sans 3', 400, 'source-sans-3-latin-400-normal.woff2'),
  fontFace('Source Sans 3', 600, 'source-sans-3-latin-600-normal.woff2'),
].join('')}</style>`;

const MARK =
  '<svg width="54" height="69" viewBox="128 96 288 368"><path d="M176 416 V144 H268 A96 96 0 0 1 268 336 H176" fill="none" stroke="#1E3A5F" stroke-width="64" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(203 175) scale(1.3)" fill="#5B95A8"><ellipse cx="50" cy="66" rx="22" ry="17"/><ellipse cx="27" cy="42" rx="8.5" ry="12" transform="rotate(-22 27 42)"/><ellipse cx="73" cy="42" rx="8.5" ry="12" transform="rotate(22 73 42)"/><ellipse cx="41" cy="28" rx="9" ry="13" transform="rotate(-7 41 28)"/><ellipse cx="59" cy="28" rx="9" ry="13" transform="rotate(7 59 28)"/></g></svg>';

// Long copy used to run under the logo (a 7-line checklist reached the
// brand mark). Once the fonts are in, shrink the text in #fit a step at a
// time until it clears the brand by 36px, down to 60% at most.
const FIT = `<script>document.fonts.ready.then(function(){var f=document.getElementById('fit'),b=document.querySelector('.brand');if(!f||!b)return;var els=[].slice.call(f.querySelectorAll('h1,ul,p'));var base=els.map(function(e){return parseFloat(getComputedStyle(e).fontSize)});var s=1;while(f.getBoundingClientRect().bottom>b.getBoundingClientRect().top-36&&s>0.62){s-=0.04;els.forEach(function(e,i){e.style.fontSize=base[i]*s+'px'})}})</script>`;

function page(width, height, inner) {
  return `<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>
html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden;background:#F5EDD6;font-family:'Source Sans 3',Arial,sans-serif;color:#1E3A5F}
.paws{position:absolute;inset:0;opacity:.07;background-image:radial-gradient(circle at 20px 20px,#1E3A5F 7px,transparent 8px);background-size:120px 120px}
.wrap{position:relative;width:${width}px;height:${height}px;box-sizing:border-box}
.pill{display:inline-block;background:#1E3A5F;color:#FEFDF9;border-radius:999px;padding:8px 22px;font-weight:600;font-size:26px}
h1{font-family:Nunito,Arial,sans-serif;font-weight:800;margin:0;line-height:1.1}
.brand{position:absolute;display:flex;align-items:center;gap:16px;font-family:Nunito,Arial,sans-serif;font-weight:800;font-size:34px}
.brand .b{color:#4A7D90}
.url{font-family:'Source Sans 3',Arial,sans-serif;font-weight:600;font-size:26px;color:#3C6779}
</style></head><body><div class="wrap"><div class="paws"></div>${inner}</div>${FIT}</body></html>`;
}

const brand = (pos) =>
  `<div class="brand" style="${pos}">${MARK}<div><span>Paw</span><span class="b">structions</span><div class="url">pawstructions.com</div></div></div>`;

function bannerHtml(draft) {
  return page(
    1200,
    630,
    `<div id="fit" style="position:absolute;left:72px;top:70px;width:1056px">
  <span class="pill">${esc(PILLARS[draft.pillar])}</span>
  <h1 style="font-size:68px;margin-top:30px;max-width:1000px">${esc(draft.banner.headline)}</h1>
  <p style="font-size:34px;margin:22px 0 0;max-width:900px;color:#2F5261">${esc(draft.banner.subline)}</p>
</div>${brand('left:72px;bottom:48px')}`
  );
}

// A text-on-image card: headline plus a checked list (checklist, problem /
// fix, myth, promo) or just a big headline (question).
function cardHtml(post, label) {
  const lines = post.format === 'question' ? [] : post.lines.slice(0, 7);
  const list = lines
    .map(
      (line) =>
        `<li style="display:flex;gap:22px;align-items:flex-start;margin:0 0 34px"><span style="flex:none;width:56px;height:56px;border-radius:50%;background:#4A7D90;color:#fff;font-size:36px;line-height:56px;text-align:center;font-weight:600">✓</span><span>${esc(line)}</span></li>`
    )
    .join('');
  const size = post.format === 'question' ? 104 : lines.length > 5 ? 80 : 88;
  return page(
    1080,
    1350,
    `<div id="fit" style="position:absolute;left:80px;top:90px;right:80px">
  <span class="pill">${esc(label)}</span>
  <h1 style="font-size:${size}px;margin:34px 0 46px">${esc(post.headline)}</h1>
  <ul style="list-style:none;padding:0;margin:0;font-size:52px;line-height:1.2;color:#243447">${list}</ul>
</div>${brand('left:80px;bottom:70px')}`
  );
}

// A multi-image story: image 1 is the hook, then one step per image.
function stepsHtml(post) {
  const steps = post.lines.slice(0, 5);
  const total = steps.length + 1;
  const pages = [
    page(
      1080,
      1080,
      `<div id="fit" style="position:absolute;left:80px;top:110px;right:80px">
  <span class="pill">1 of ${total}</span>
  <h1 style="font-size:96px;margin-top:44px">${esc(post.headline)}</h1>
</div>${brand('left:80px;bottom:70px')}`
    ),
  ];
  steps.forEach((step, i) => {
    pages.push(
      page(
        1080,
        1080,
        `<div id="fit" style="position:absolute;left:80px;top:110px;right:80px">
  <span class="pill">${i + 2} of ${total}</span>
  <div style="margin-top:60px;width:150px;height:150px;border-radius:50%;background:#1E3A5F;color:#FEFDF9;font-family:Nunito,Arial,sans-serif;font-weight:800;font-size:90px;line-height:150px;text-align:center">${i + 1}</div>
  <h1 style="font-size:88px;margin-top:50px">${esc(step)}</h1>
</div>${brand('left:80px;bottom:70px')}`
      )
    );
  });
  return pages;
}

function render(html, width, height, outFile) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paws-card-'));
  const htmlFile = path.join(dir, 'card.html');
  fs.writeFileSync(htmlFile, html);
  execFileSync(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      `--window-size=${width},${height}`,
      '--virtual-time-budget=6000',
      `--screenshot=${outFile}`,
      `file://${htmlFile}`,
    ],
    { stdio: 'ignore' }
  );
  if (!fs.existsSync(outFile) || fs.statSync(outFile).size < 10000) {
    // An empty or broken image must stop the run before anything is posted.
    throw new Error(`rendering ${path.basename(outFile)} produced no usable image`);
  }
}

const LABELS = {
  checklist: 'Save this checklist',
  problem_fix: 'Problem and fix',
  myth: 'Myth vs fact',
  question: 'Your turn',
  promo: 'Pawstructions',
};

// ---------------------------------------------------------------------------

// The illustrated images the art job on Tim's Mac made for this draft
// (scripts/art/blog_art.py), as { 'banner.jpg': url, 'post1.jpg': url, ... }.
// Each one replaces the matching text card; anything missing keeps the text
// card, so a draft whose art never arrived still publishes.
async function fetchArt(art, dir) {
  const files = {};
  for (const [name, url] of Object.entries(art || {})) {
    if (!/^[a-z0-9-]+\.jpg$/.test(name)) continue;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const file = path.join(dir, name);
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      if (fs.statSync(file).size > 20000) files[name.replace(/\.jpg$/, '')] = file;
    } catch (err) {
      console.warn(`art ${name} not used: ${err.message || err}`);
    }
  }
  return files;
}

function localArt(dir) {
  const files = {};
  if (!dir) return files;
  for (const name of fs.readdirSync(dir)) if (name.endsWith('.jpg')) files[name.replace(/\.jpg$/, '')] = path.join(dir, name);
  return files;
}

// Text cards for every post, swapped for the illustrated version where one
// exists (same names: post1, post2-image1 ...).
function withArt(images, art) {
  return images.map((file) => art[path.basename(file, '.png')] || file);
}

function renderSocial(draft, dir) {
  const images = [];
  draft.social.forEach((post, i) => {
    const n = i + 1;
    if (post.format === 'steps') {
      stepsHtml(post).forEach((html, j) => {
        const file = path.join(dir, `post${n}-image${j + 1}.png`);
        render(html, 1080, 1080, file);
        images.push(file);
      });
    } else {
      const file = path.join(dir, `post${n}.png`);
      render(cardHtml(post, LABELS[post.format] || 'Pawstructions'), 1080, 1350, file);
      images.push(file);
    }
  });
  return images;
}

async function main() {
  if (DRY_RUN) {
    const draft = JSON.parse(fs.readFileSync(DRY_RUN, 'utf8'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paws-preview-'));
    // ART_DIR=<folder of finished .jpg files> previews the swap-in too.
    const art = localArt(process.env.ART_DIR);
    if (art.banner) fs.copyFileSync(art.banner, path.join(dir, 'banner.jpg'));
    else render(bannerHtml(draft), 1200, 630, path.join(dir, 'banner.png'));
    const images = withArt(renderSocial(draft, dir), art);
    console.log(`Preview rendered to ${dir} (banner + ${images.length} Facebook image(s)):`);
    for (const file of images) console.log(`  ${file}`);
    return;
  }

  const { draft, art: artLinks } = await call({ action: 'next' });
  if (!draft) {
    console.log('Nothing approved to publish.');
    return;
  }

  const slug = draft.slug;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`bad slug: ${slug}`);
  const mdPath = path.join(ROOT, 'content', 'blog', `${slug}.md`);
  if (fs.existsSync(mdPath)) throw new Error(`${slug}.md already exists`);

  // The publish date is today in Minnesota, not UTC.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
  const artDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paws-art-'));
  const art = await fetchArt(artLinks, artDir);
  console.log(`Illustrated images from the art job: ${Object.keys(art).length}`);

  const ext = art.banner ? 'jpg' : 'png';
  const imageRel = `/blog/images/${slug}.${ext}`;
  const bannerFile = path.join(ROOT, 'public', 'blog', 'images', `${slug}.${ext}`);
  fs.mkdirSync(path.dirname(bannerFile), { recursive: true });
  if (art.banner) fs.copyFileSync(art.banner, bannerFile);
  else render(bannerHtml(draft), 1200, 630, bannerFile);

  const markdown = `---
title: ${fm(draft.title)}
description: ${fm(draft.description)}
date: ${today}
pillar: ${draft.pillar}
image: ${imageRel}
imageAlt: ${fm(`${draft.banner.headline}. ${draft.banner.subline}`)}
tags: [${draft.tags.map((t) => fm(t).replace(/,/g, '')).join(', ')}]
cta: ${draft.cta}
---

${draft.body.trim()}
`;
  fs.writeFileSync(mdPath, markdown);

  const socialDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paws-social-'));
  const images = withArt(renderSocial(draft, socialDir), art);

  const git = (...args) => execFileSync('git', args, { cwd: ROOT, stdio: 'inherit' });
  git('add', mdPath, bannerFile);
  git('commit', '-m', `Blog: ${fm(draft.title)}\n\nApproved draft ${draft.id}, published by the blog schedule.`);
  git('push', 'origin', 'HEAD:main');

  const url = `${SITE}/blog/${slug}/`;
  await call({
    action: 'published',
    id: draft.id,
    url,
    images: images.map((file) => ({ name: path.basename(file), base64: fs.readFileSync(file).toString('base64') })),
  });
  console.log(`Published ${url} with ${images.length} Facebook image(s).`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
