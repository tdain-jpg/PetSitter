// Edge Function: blog-pipeline
//
// Researches topics, drafts blog articles with their Facebook posts, and
// publishes them. Driven by the GitHub Actions schedule in
// .github/workflows/blog.yml.
//
// Since 2026-12-05 (Tim's call: "the blogs are good") a draft that passes the
// voice check is approved as soon as it is written and goes out on the next
// publish day, and Tim gets a "Blog posted" email when it is live. A draft the
// voice check flags is held and emailed to Tim for approval as before,
// through the static page at pawstructions.com/blog-review.
//
// Everything here runs on Pawstructions' own accounts: its Supabase project,
// its ANTHROPIC_API_KEY, its Brevo sender. Pawstructions is a separate
// business from MouseTech, so nothing borrows MouseTech's n8n server, keys or
// WordPress, by Tim's rule (2026-11-22).
//
// DEPLOYMENT NOTE: deploy with JWT verification DISABLED (verify_jwt = false
// in supabase/config.toml). The schedule authenticates with x-cron-secret, the
// review page with the per-draft token in the approval email.
//
// Secrets: CRON_SECRET, ANTHROPIC_API_KEY, BREVO_API_KEY (all already set for
// other functions), BLOG_APPROVER_EMAIL, the inbox that approves drafts, and
// BLOG_ART_SECRET, which only the art job holds.
//
// Art: each draft describes one illustrated scene per image, using the fixed
// cast below. The art job on Tim's Mac (ComfyUI) draws them, lays out the
// banner and Facebook images, and uploads them to the private blog-art bucket,
// writing manifest.json last. The publish run uses those finished images when
// the manifest is there and falls back to plain text cards when it is not, so
// a Mac that was off never stops an article.
//
// Contract (POST, JSON body { action, ... }):
//   with header 'x-cron-secret: <CRON_SECRET>':
//     research   -> add fresh topics from pet-travel news and blogs
//     draft      -> write one article from the best waiting topic, email it
//     next       -> the oldest approved draft, for the publish run (or null)
//     published  -> { id, url, images: [{ name, base64 }] } mark it published
//                   and email the Facebook pack with the images attached
//   with header 'x-art-secret: <BLOG_ART_SECRET>' (the art job on Tim's Mac,
//   petsitter/scripts/art/blog_art.py):
//     art-queue  -> drafts (pending or approved) with no finished art yet
//     art-upload -> { id, name, base64 } store one image in blog-art/<id>/
//     art-status -> { ok, reason } the Mac's last check-in (mac-status.json)
//   with the cron secret, also:
//     art-check  -> email Tim when a draft has waited 2.5+ hours with no art,
//                   saying why if the Mac told us (or that it went quiet)
//   with the draft's token (no cron secret; called by /blog-review):
//     review     -> { id, token } -> { title, status }
//     decide     -> { id, token, decision: 'approve' | 'reject' }
//
// Lessons carried from MouseTech's pipeline (incidents, not code): a model's
// reply must never be published as an article, so drafts are validated
// before anyone sees them; the topic list must warn when it runs low instead
// of quietly producing nothing; and nothing posts without Tim saying yes.

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk';
import { marked } from 'npm:marked@15.0.12';

const MODEL = 'claude-opus-5-5';
const SITE = 'https://pawstructions.com';
const REVIEW_URL = `${SITE}/blog-review`;
const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const SENDER = { name: 'Pawstructions', email: 'noreply@pawstructions.com' };

const PILLARS = ['plan', 'leave', 'take', 'fix'] as const;
const PILLAR_NAMES: Record<string, string> = {
  plan: 'Plan the trip',
  leave: 'Leaving them home',
  take: 'Taking them along',
  fix: 'Problems and fixes',
};

// The illustrated cast (petsitter/brand/characters/<name>.png are their
// reference drawings). Scenes may only use these, so every picture shows
// people and pets readers have seen before.
const CAST: Record<string, string> = {
  maya: 'Maya, a pet owner in her thirties, mum of June',
  sam: 'Sam, a pet owner in his thirties, dad of June',
  june: 'June, their eight-year-old daughter',
  walt: 'Walt, a retired neighbor and owner of Moose',
  priya: 'Priya, a professional pet sitter in her twenties',
  biscuit: 'Biscuit, the family dog, a scruffy golden mixed breed',
  pepper: 'Pepper, the family cat, a gray tabby',
  moose: "Moose, Walt's old beagle",
};
const CAST_NAMES = Object.keys(CAST);
const ART_BUCKET = 'blog-art';
const MAC_STATUS = 'mac-status.json';
const ART_LATE_MS = 150 * 60 * 1000;
// The Mac job runs every 30 minutes; silence for longer than this means it
// is off, asleep, or the job stopped.
const MAC_QUIET_MS = 75 * 60 * 1000;

const SCENE = {
  type: 'object',
  additionalProperties: false,
  required: ['scene', 'cast'],
  properties: {
    scene: { type: 'string' },
    cast: { type: 'array', items: { type: 'string', enum: CAST_NAMES } },
  },
};

const NO_REPEAT_DAYS = 90;
const LOW_TOPICS = 8;
const MIN_WORDS = 800;

// Tim's voice. Every article and caption is written as Tim, in the first
// person. Built from his own writing (his saved email style plus his
// "Gift of Vision" letter) on 2026-12-01; edit here when he gives feedback on
// how a draft sounds.
const VOICE = `Write as Tim, the founder of Pawstructions, in the first person. Tim's writing is thoughtful, personal and reflective. He doesn't just tell people what something is or does; he helps them see why it matters and where they fit into something larger. It should read like a real person talking, not like a blog post an AI drafted.

How Tim writes:
1. He starts with an idea, not an announcement. Open with a short reflection or observation about pets, people or travel that leads naturally into the practical subject. Never open by announcing the topic or the article.
2. He connects everyday things to larger ideas. A leash, a feeding note on the fridge or a sitter's text becomes a way of thinking about trust, responsibility, love or letting go.
3. He acknowledges uncertainty. He doesn't pretend to have every answer. He says when rules vary, when there's no single right choice, and when the reader knows their own pet better than any guide.
4. His gratitude and warmth are specific and understated, never gushing.
5. He ends with a memorable thought: one or two short, quiet sentences that stay with the reader. No summary, no "in conclusion", no sales line as the last word.

Mechanics:
- Plain, concrete words. Mid-length sentences, with a short one now and then for emphasis.
- Explains why in the same breath ("because ...").
- Contractions, but not every time.
- Calm and even. No exclamation marks, no emoji in the article, no hype.
- Never use em dashes or en dashes. Use a comma, a period or a new sentence.
- Never build "it's not X, it's Y" or "not just X, but Y" contrasts.
- Avoid these words and phrases: leverage, delve, dive in, journey, navigate, unlock, elevate, seamless, robust, game-changer, ultimate, must-have, peace of mind, furry friend, fur baby, pawsome, quietly, honestly (as filler), "whether you're", "in this article", "let's explore", "it's important to note", "at the end of the day".
- Don't write lists of exactly three adjectives, and don't stack rhetorical questions.

Honesty about Tim's life: Tim has two dogs, Clark and Lillee, and you may mention them by name now and then. Never invent anything that happened to Tim, his dogs, his family or anyone else: no made-up trips, emergencies, conversations, sitters or memories. Use reflection, observation and "I've come to believe" thinking instead of invented stories.

The middle of the article still has to be genuinely useful: practical, specific steps and checklists a reader can act on. The voice frames the help; it doesn't replace it.`;

// Words that give away an AI draft. Found ones are listed at the top of the
// approval email so Tim can see them before approving.
const VOICE_FLAGS = ['delve', 'leverage', 'dive in', 'journey', 'navigate', 'unlock', 'elevate', 'seamless', 'robust', 'game-changer', 'ultimate', 'must-have', 'peace of mind', 'furry friend', 'fur baby', 'pawsome', 'quietly', "whether you're", 'in this article', "let's explore", "it's important to note", "at the end of the day", "it's not just", '!'];

// Phrases that mean the model answered the prompt instead of writing the post.
const ECHO_PHRASES = ['please provide', 'as an ai', "i'm sorry, but", 'i cannot help', 'here is the article', "here's the article"];

// Keyless feeds. Google News pulls from the travel and pet sites people
// actually read; GoPetFriendly is a pet-travel blog with a working feed.
// Rover, BringFido, AKC and TrustedHousesitters block or return empty feeds
// to a server (checked 2026-11-29).
const FEEDS = [
  'https://news.google.com/rss/search?q=%22traveling%20with%20pets%22&hl=en-US&gl=US&ceid=US:en',
  'https://news.google.com/rss/search?q=%22pet%20sitter%22%20travel&hl=en-US&gl=US&ceid=US:en',
  'https://news.google.com/rss/search?q=%22pet%20friendly%22%20hotel%20OR%20airbnb&hl=en-US&gl=US&ceid=US:en',
  'https://news.google.com/rss/search?q=%22flying%20with%20a%20dog%22%20OR%20%22flying%20with%20a%20cat%22&hl=en-US&gl=US&ceid=US:en',
  'https://news.google.com/rss/search?q=dog%20boarding%20OR%20kennel%20vacation&hl=en-US&gl=US&ceid=US:en',
  'https://www.gopetfriendly.com/blog/feed/',
];

const CORS = {
  'Access-Control-Allow-Origin': SITE,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Same rules as the site build (petsitter/scripts/safe-markdown.js; keep the
// two in step): raw HTML in a draft is shown, never run, and links and images
// keep only safe URLs, so the approval email shows exactly what the site will.
function urlScheme(href: string): string | null {
  const decoded = href
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;|&newline;/gi, '')
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000- \u007f-\u009f]/g, '')
    .toLowerCase();
  const m = decoded.match(/^([a-z][a-z0-9+.-]*):/);
  if (!m || /[/?#]/.test(decoded.slice(0, m[0].length - 1))) return null;
  return m[1];
}
function safeUrl(href: string | null | undefined, allowed: string[]): string | null {
  if (!href) return null;
  const scheme = urlScheme(href);
  return scheme === null || allowed.includes(scheme) ? href : null;
}
marked.use({
  renderer: {
    html: ({ text }: { text: string }) => escapeHtml(text),
    // deno-lint-ignore no-explicit-any
    link(this: any, { href, title, tokens }: { href: string; title?: string | null; tokens: unknown[] }) {
      const text = this.parser.parseInline(tokens);
      const url = safeUrl(href, ['http', 'https', 'mailto', 'tel']);
      if (!url) return text;
      return `<a href="${escapeHtml(url)}"${title ? ` title="${escapeHtml(title)}"` : ''}>${text}</a>`;
    },
    image({ href, title, text }: { href: string; title?: string | null; text: string }) {
      const url = safeUrl(href, ['http', 'https']);
      if (!url) return escapeHtml(text);
      return `<img src="${escapeHtml(url)}" alt="${escapeHtml(text)}"${title ? ` title="${escapeHtml(title)}"` : ''}>`;
    },
  },
});

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

interface Mailer {
  key: string;
  to: string;
}

// ----------------------------------------------------------------------------
// Claude

async function askClaude<T>(
  anthropic: Anthropic,
  prompt: string,
  schema: Record<string, unknown>,
  effort: 'low' | 'medium' | 'high'
): Promise<T> {
  // Same call shape as generate-cheat-sheet: server-side fallback so a
  // classifier false positive is re-served on another model instead of
  // failing the run. Structured output guarantees parseable JSON.
  const message = await anthropic.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort, format: { type: 'json_schema', schema } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: [{ role: 'user', content: prompt }],
  } as Anthropic.Beta.Messages.MessageCreateParamsNonStreaming);

  if (message.stop_reason === 'refusal') {
    throw new Error(`claude refused (${message.stop_details?.category ?? 'unknown'})`);
  }
  if (message.stop_reason === 'max_tokens') {
    throw new Error('claude hit max_tokens; refusing a truncated result');
  }
  const text = message.content
    .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('');
  return JSON.parse(text) as T;
}

// ----------------------------------------------------------------------------
// Research

interface Headline {
  title: string;
  link: string;
}

function parseFeed(xml: string): Headline[] {
  const items: Headline[] = [];
  for (const match of xml.matchAll(/<item\b[\s\S]*?<\/item>/g)) {
    const item = match[0];
    const pick = (tag: string) => {
      const m = item.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
      return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').trim() : '';
    };
    const title = pick('title')
      .replace(/&amp;/g, '&')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&quot;/g, '"');
    const link = pick('link');
    if (title && link) items.push({ title, link });
  }
  return items;
}

async function fetchHeadlines(): Promise<Headline[]> {
  const results = await Promise.allSettled(
    FEEDS.map(async (url) => {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PawstructionsBot/1.0; +https://pawstructions.com)' },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`${url} -> ${res.status}`);
      return parseFeed(await res.text()).slice(0, 25);
    })
  );
  const seen = new Set<string>();
  const out: Headline[] = [];
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const h of result.value) {
      const key = h.title.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(h);
    }
  }
  return out;
}

// Titles already published (from the live feed, which includes posts written
// by hand) plus every topic and draft from the no-repeat window.
async function recentTitles(db: SupabaseClient): Promise<string[]> {
  const since = new Date(Date.now() - NO_REPEAT_DAYS * 864e5).toISOString();
  const titles: string[] = [];
  try {
    const feed = await fetch(`${SITE}/blog/feed.xml`, { signal: AbortSignal.timeout(10000) });
    if (feed.ok) titles.push(...parseFeed(await feed.text()).map((h) => h.title));
  } catch {
    // The feed is a convenience; the tables below are the real record.
  }
  const { data: topics } = await db.from('blog_topics').select('title').gte('created_at', since);
  const { data: drafts } = await db.from('blog_drafts').select('title').gte('created_at', since);
  titles.push(...(topics ?? []).map((t) => t.title), ...(drafts ?? []).map((d) => d.title));
  return [...new Set(titles)];
}

const TOPIC_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['topics'],
  properties: {
    topics: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'angle', 'pillar', 'cta', 'source_urls'],
        properties: {
          title: { type: 'string' },
          angle: { type: 'string' },
          pillar: { type: 'string', enum: [...PILLARS] },
          cta: { type: 'string', enum: ['plus', 'pro'] },
          source_urls: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
};

async function research(db: SupabaseClient, anthropic: Anthropic) {
  const headlines = await fetchHeadlines();
  if (headlines.length < 10) {
    // Too little to work from is a failure to report, not a quiet empty run.
    throw new Error(`only ${headlines.length} headlines came back from the feeds`);
  }
  const avoid = await recentTitles(db);

  const prompt = `You plan articles for the Pawstructions blog. Pawstructions is a pet-care app: owners build one care guide for their pets (feeding, medications, vet and emergency contacts, home details, daily routine) and share it with their pet sitter by link or PDF. Sitters use it to follow a daily checklist and post check-ins and photos.

The blog mixes the joy of stress-free travel with the real needs of pet owners. Four pillars:
- plan: planning a trip when you have pets (before you go)
- leave: leaving pets home with a sitter, friend, family member or boarding
- take: traveling with pets (pet-friendly hotels and Airbnbs, flying, road trips, finding a sitter or walker at your destination)
- fix: problems and their fixes (sitter can't reach the vet, pet stops eating, lost keys, anxious pets)

Below are recent headlines from pet-travel news and blogs. Use them only to learn what people are asking about right now. Never copy a headline; propose original articles that answer a real question an owner has.

Propose 10 article topics. Spread them across all four pillars. Each needs:
- title: a specific, useful working title (not clickbait)
- angle: one sentence on what the article will help the reader do
- pillar: plan, leave, take or fix
- cta: "pro" only when the article is written for professional pet sitters; otherwise "plus"
- source_urls: the headline links that inspired it (may be empty)

Do not propose anything that covers the same ground as these existing titles:
${avoid.map((t) => `- ${t}`).join('\n') || '- (none yet)'}

Recent headlines:
${headlines.map((h) => `- ${h.title} (${h.link})`).join('\n')}`;

  const { topics } = await askClaude<{ topics: Array<Record<string, unknown>> }>(anthropic, prompt, TOPIC_SCHEMA, 'low');
  const rows = topics
    .filter((t) => typeof t.title === 'string' && t.title.trim())
    .map((t) => ({
      title: String(t.title).trim(),
      angle: String(t.angle ?? '').trim(),
      pillar: String(t.pillar),
      cta: t.cta === 'pro' ? 'pro' : 'plus',
      source_urls: Array.isArray(t.source_urls) ? t.source_urls.map(String).slice(0, 5) : [],
    }));
  if (rows.length) {
    const { error } = await db.from('blog_topics').insert(rows);
    if (error) throw new Error(`saving topics failed: ${error.message}`);
  }
  const waiting = await countWaiting(db);
  return { headlines: headlines.length, added: rows.length, waiting };
}

async function countWaiting(db: SupabaseClient): Promise<number> {
  const { count } = await db.from('blog_topics').select('id', { count: 'exact', head: true }).eq('status', 'new');
  return count ?? 0;
}

// ----------------------------------------------------------------------------
// Draft

const DRAFT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'description', 'slug', 'tags', 'body', 'banner', 'social'],
  properties: {
    title: { type: 'string' },
    description: { type: 'string' },
    slug: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
    body: { type: 'string' },
    banner: {
      type: 'object',
      additionalProperties: false,
      required: ['headline', 'subline', 'art'],
      properties: { headline: { type: 'string' }, subline: { type: 'string' }, art: SCENE },
    },
    social: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['format', 'headline', 'lines', 'caption', 'first_comment', 'day', 'art'],
        properties: {
          format: { type: 'string', enum: ['checklist', 'steps', 'problem_fix', 'myth', 'question', 'promo'] },
          headline: { type: 'string' },
          lines: { type: 'array', items: { type: 'string' } },
          caption: { type: 'string' },
          first_comment: { type: 'string' },
          day: { type: 'integer' },
          art: SCENE,
          spot: SCENE,
        },
      },
    },
  },
};

interface Draft {
  title: string;
  description: string;
  slug: string;
  tags: string[];
  body: string;
  banner: { headline: string; subline: string; art?: Scene };
  social: Array<{
    format: string;
    headline: string;
    lines: string[];
    caption: string;
    first_comment: string;
    day: number;
    art?: Scene;
    spot?: Scene;
  }>;
}

interface Scene {
  scene: string;
  cast: string[];
}

async function pickTopic(db: SupabaseClient) {
  const { data: recent } = await db.from('blog_drafts').select('pillar').order('created_at', { ascending: false }).limit(2);
  const avoid = new Set((recent ?? []).map((r) => r.pillar));
  const { data: waiting } = await db
    .from('blog_topics')
    .select('*')
    .eq('status', 'new')
    .order('created_at', { ascending: true })
    .limit(30);
  if (!waiting?.length) return null;
  // Rotate pillars: prefer one the last two drafts didn't use.
  return waiting.find((t) => !avoid.has(t.pillar)) ?? waiting[0];
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70)
    .replace(/-+$/g, '');
}

function validate(draft: Draft): string[] {
  const problems: string[] = [];
  const words = wordCount(draft.body);
  if (words < MIN_WORDS) problems.push(`only ${words} words`);
  const lower = `${draft.title}\n${draft.body}`.toLowerCase();
  const echo = ECHO_PHRASES.find((p) => lower.includes(p));
  if (echo) problems.push(`contains "${echo}"`);
  if (!draft.title.trim() || !draft.description.trim()) problems.push('missing title or description');
  if (draft.social.length < 3) problems.push(`only ${draft.social.length} social posts`);
  // Art is optional (publishing falls back to text cards), so a bad scene is
  // dropped rather than failing the draft.
  const clean = (art?: Scene) =>
    art && art.scene?.trim() && art.cast?.length && art.cast.length <= 2 && art.cast.every((c) => CAST_NAMES.includes(c))
      ? { scene: art.scene.trim(), cast: art.cast }
      : undefined;
  draft.banner.art = clean(draft.banner.art);
  for (const post of draft.social) {
    post.art = clean(post.art);
    post.spot = post.format === 'steps' ? clean(post.spot) : undefined;
  }
  return problems;
}

interface Topic {
  id: string;
  title: string;
  angle: string | null;
  pillar: string;
  cta: string;
}

// Writes one article plus its Facebook posts for a topic, in Tim's voice, and
// runs the checks. Used by both draft (new topic) and redraft (same topic).
async function writeArticle(anthropic: Anthropic, topic: Topic): Promise<Draft> {
  const cta =
    topic.cta === 'pro'
      ? 'The reader is a professional pet sitter. Pawstructions Pro ($9/month or $79/year after a 30-day free trial) keeps every client guide, routine and vet detail on their phone, with check-ins and photos that reassure owners.'
      : 'The reader is a pet owner. Pawstructions is free for owners (unlimited pets, guides, share links your sitter opens with no account, PDF export). Plus ($3/month or $24/year per household) adds unlimited trips with live sitter check-ins, photos and the Today checklist, and unlimited AI cheat sheets for the fridge.';

  const prompt = `Write one article for the Pawstructions blog, plus the Facebook posts that promote it.

Topic: ${topic.title}
Angle: ${topic.angle}
Pillar: ${PILLAR_NAMES[topic.pillar]}

About Pawstructions: a pet-care app. Owners build one care guide for their pets (feeding, medications, vet and emergency contacts, home details, daily routine) and share it with whoever looks after them by link, PDF or printed cheat sheet. ${cta}

The business goal is free sign-ups and paid upgrades, but the readers are passionate pet owners. Be genuinely useful first. Mention Pawstructions once or twice in the body, only where it honestly solves the problem being discussed, in one plain sentence. Never invent features. A plan comparison and sign-up box is added automatically after the article, so don't write one.

Article rules:
- 1000 to 1500 words of Markdown. Start with a short, warm opening that names the real situation. Use ## headings, short paragraphs, and bulleted or numbered lists where they help. Practical and specific.
- Do not start the body with a # heading; the title is shown separately.
- No invented statistics, studies, quotes, prices, laws, airline or hotel policies. When rules vary (airlines, hotels, countries), say so and tell the reader to check with the provider.
- American English, in Tim's voice (below).
- No raw HTML.

Also return:
- title: under 70 characters, specific and plain.
- description: one or two sentences for search results, under 160 characters.
- slug: lowercase-words-with-dashes, under 60 characters.
- tags: 4 to 6 search phrases.
- banner: headline (under 8 words) and subline (under 12 words) for the article's banner image.
- social: 4 Facebook image posts for the week after publishing:
  1. format "checklist", day 0: the article's most useful checklist as a text-on-image card (headline plus 5 to 7 short lines).
  2. format "steps", day 2: a 4 to 5 image story. headline is the hook on image one; each line is one step shown on its own image.
  3. format "problem_fix" or "myth", day 4: one real problem and its fix, or one common myth corrected.
  4. format "question", day 6: one open question that invites owners to share their own experience, with a short headline for the image.
- art: every banner and every social post gets one illustration, described as art.scene and drawn with only these recurring characters, listed by id in art.cast (one or two per picture, never anyone else):
${Object.entries(CAST).map(([id, who]) => `  ${id}: ${who}`).join('\n')}
  The steps post also gets spot: a small, simple picture of one pet with one object that fits the topic, on a plain background, for the step images.
  Write each scene as one or two plain sentences for an illustrator: the place, what each character is doing, the mood. Name characters by their first name. A scene illustrates the moment the image is about, never a trip, event or incident presented as something that happened to Tim. No writing, signs, screens with text, logos or flags in the picture. Banner: the characters on the right two thirds with open sky or wall on the left, where the headline sits. Checklist and problem_fix or myth: a wide scene. Question: the characters in the lower two thirds.
  For every post: caption under 90 words that opens with a real situation, gives two or three useful lines, and ends with an open question; end the caption with "Full guide in the first comment." except on the question post. first_comment is the comment text that will carry the link; write {{URL}} where the link goes. Lines on images are under 8 words each. One emoji at most per caption, and no hashtags. Never use engagement bait such as "comment YES", "tag a friend" or "like if". Captions are in Tim's voice too.

Tim's voice:
${VOICE}`;

  const result = await askClaude<Draft>(anthropic, prompt, DRAFT_SCHEMA, 'high');
  const problems = validate(result);
  if (problems.length) throw new Error(`draft rejected by checks: ${problems.join('; ')}`);
  return result;
}

async function uniqueSlug(db: SupabaseClient, wanted: string, ownId?: string): Promise<string> {
  const slug = slugify(wanted);
  const { data: clash } = await db.from('blog_drafts').select('id, slug').like('slug', `${slug}%`);
  const others = (clash ?? []).filter((c) => c.id !== ownId);
  return others.some((c) => c.slug === slug) ? `${slug}-${others.length + 1}` : slug;
}

async function draft(db: SupabaseClient, anthropic: Anthropic, mail: Mailer) {
  let topic = await pickTopic(db);
  if (!topic) {
    await research(db, anthropic);
    topic = await pickTopic(db);
    if (!topic) throw new Error('no topics left even after a research pass');
  }
  const result = await writeArticle(anthropic, topic);

  const slug = await uniqueSlug(db, slugify(result.slug) ? result.slug : result.title);
  // Clean drafts publish on their own; a draft the voice check flags waits for
  // Tim, so a drifting model cannot put words on the site he would not say.
  const flags = voiceFlags(result);
  const auto = flags.length === 0;

  const token = randomToken();
  const { data: row, error } = await db
    .from('blog_drafts')
    .insert({
      topic_id: topic.id,
      slug,
      title: result.title.trim(),
      description: result.description.trim(),
      pillar: topic.pillar,
      cta: topic.cta,
      tags: result.tags.slice(0, 6),
      body: result.body.trim(),
      banner: result.banner,
      social: result.social.slice(0, 5),
      token_hash: await sha256(token),
      ...(auto ? { status: 'approved', decided_at: new Date().toISOString() } : {}),
    })
    .select('id')
    .single();
  if (error || !row) throw new Error(`saving the draft failed: ${error?.message}`);
  await db.from('blog_topics').update({ status: 'drafted' }).eq('id', topic.id);

  const waiting = await countWaiting(db);
  if (!auto) await sendApprovalEmail(mail, row.id, token, { ...result, slug, pillar: topic.pillar }, waiting);
  return { id: row.id, slug, words: wordCount(result.body), waiting, auto_approved: auto, flags };
}

// ----------------------------------------------------------------------------
// Art

async function artFiles(db: SupabaseClient, id: string, folder = ''): Promise<string[]> {
  const { data } = await db.storage.from(ART_BUCKET).list(folder ? `${id}/${folder}` : id, { limit: 100 });
  return (data ?? []).filter((f) => f.id).map((f) => (folder ? `${folder}/${f.name}` : f.name));
}

// Drafts still waiting for art: pending or approved, with scenes, and no
// manifest yet. `only` asks for one draft by id whatever its state (testing).
async function artQueue(db: SupabaseClient, only: unknown) {
  let query = db.from('blog_drafts').select('id, pillar, status, created_at, banner, social').order('created_at', { ascending: true });
  query = typeof only === 'string' && /^[0-9a-f-]{36}$/.test(only) ? query.eq('id', only) : query.in('status', ['pending', 'approved']);
  const { data } = await query.limit(10);
  const out = [];
  for (const row of data ?? []) {
    if (!(row.banner as Draft['banner'])?.art) continue;
    const have = await artFiles(db, row.id);
    if (have.includes('manifest.json')) continue;
    out.push({ ...row, pillar_name: PILLAR_NAMES[row.pillar], raw: await artFiles(db, row.id, 'raw') });
  }
  return out;
}

// The finished images for the publish run, as short-lived download links,
// keyed by file name (banner.jpg, post1.jpg, post2-image3.jpg ...). Null when
// the art job has not finished this draft.
async function finishedArt(db: SupabaseClient, id: string): Promise<Record<string, string> | null> {
  const top = await artFiles(db, id);
  if (!top.includes('manifest.json')) return null;
  const files = await artFiles(db, id, 'final');
  if (!files.length) return null;
  const { data } = await db.storage.from(ART_BUCKET).createSignedUrls(files.map((f) => `${id}/${f}`), 3600);
  const out: Record<string, string> = {};
  for (const item of data ?? []) {
    if (item.signedUrl && item.path) out[item.path.split('/').pop()!] = item.signedUrl;
  }
  return Object.keys(out).length ? out : null;
}

// Drafts that should have pictures by now and don't. Runs from the schedule
// (3 hours after a draft is written, and 1 hour before publishing), so at most
// two emails per draft. A Mac-side alert could not cover a Mac that is off.
async function artCheck(db: SupabaseClient, mail: Mailer) {
  const late = (await artQueue(db, null)).filter(
    (d) => Date.now() - new Date((d as { created_at: string }).created_at).getTime() > ART_LATE_MS
  );
  if (!late.length) return { late: 0 };

  let why = "Your Mac hasn't checked in at all. Check that it is on and the art job is installed.";
  const { data } = await db.storage.from(ART_BUCKET).download(MAC_STATUS);
  if (data) {
    const st = JSON.parse(await data.text()) as { at: string; ok: boolean; reason: string };
    const ago = Date.now() - new Date(st.at).getTime();
    const when = new Date(st.at).toLocaleString('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' });
    if (ago > MAC_QUIET_MS) why = `Your Mac last checked in ${when} (Central). It is probably off or asleep.`;
    else if (!st.ok) why = `Your Mac reported a problem at ${when} (Central): ${st.reason}`;
    else why = `Your Mac checked in at ${when} (Central) with no error, so it may still be drawing. If this repeats, look at the log on the Mac.`;
  }

  const list = late
    .map((d) => `<li>${escapeHtml((d as { banner?: { headline?: string } }).banner?.headline ?? d.id)} (${escapeHtml(String(d.status))})</li>`)
    .join('');
  const body = `<p style="margin:0 0 14px;">${escapeHtml(why)}</p>
<ul style="margin:0 0 14px;padding-left:20px;">${list}</ul>
<p style="margin:0;color:#5C6B7A;">Nothing is lost. If the pictures aren't ready by publish time, the article goes out with plain text cards instead. Log on the Mac: ~/Library/Logs/pawstructions-blog-art.log</p>`;
  await sendEmail(mail, 'Blog art not ready', shell('Blog pictures are late', body));
  return { late: late.length };
}

async function clearArt(db: SupabaseClient, id: string) {
  const files = [...(await artFiles(db, id)), ...(await artFiles(db, id, 'raw')), ...(await artFiles(db, id, 'final'))];
  if (files.length) await db.storage.from(ART_BUCKET).remove(files.map((f) => `${id}/${f}`));
}

// ----------------------------------------------------------------------------
// Email

function shell(heading: string, body: string): string {
  return `<!doctype html><html><body style="margin:0;padding:0;background:#F5EDD6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5EDD6;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#FEFDF9;border-radius:12px;"><tr>
<td style="padding:28px;font-family:Arial,Helvetica,sans-serif;color:#263544;font-size:15px;line-height:1.6;">
<p style="margin:0 0 16px;font-size:13px;font-weight:bold;letter-spacing:1px;color:#1E3A5F;">PAWSTRUCTIONS BLOG</p>
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:#1E3A5F;">${heading}</h1>
${body}
</td></tr></table></td></tr></table></body></html>`;
}

function button(label: string, href: string, color: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:${color};color:#FFFFFF;text-decoration:none;font-weight:bold;padding:12px 26px;border-radius:8px;margin:0 8px 8px 0;">${escapeHtml(label)}</a>`;
}

function socialPreview(social: Draft['social'], url?: string): string {
  return social
    .map((post, i) => {
      const comment = url ? post.first_comment.replaceAll('{{URL}}', url) : post.first_comment;
      return `<div style="border:1px solid #E8DFC6;border-radius:10px;padding:14px 16px;margin:0 0 12px;">
<p style="margin:0 0 6px;font-size:13px;color:#5C6B7A;">Post ${i + 1} · ${escapeHtml(post.format)} · day ${post.day}</p>
<p style="margin:0 0 6px;font-weight:bold;color:#1E3A5F;">${escapeHtml(post.headline)}</p>
<ul style="margin:0 0 8px;padding-left:20px;">${post.lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
<p style="margin:0 0 6px;white-space:pre-wrap;">${escapeHtml(post.caption)}</p>
<p style="margin:0;font-size:14px;color:#3C6779;"><b>First comment:</b> ${escapeHtml(comment)}</p>
</div>`;
    })
    .join('');
}

async function sendEmail(
  mail: Mailer,
  subject: string,
  html: string,
  attachment?: Array<{ name: string; content: string }>
) {
  const res = await fetch(BREVO_ENDPOINT, {
    method: 'POST',
    headers: { 'api-key': mail.key, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: SENDER,
      to: [{ email: mail.to }],
      subject: subject.replace(/[\r\n\t]+/g, ' ').slice(0, 200),
      htmlContent: html,
      ...(attachment?.length ? { attachment } : {}),
    }),
  });
  if (!res.ok) throw new Error(`brevo ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
}

function voiceFlags(d: Draft): string[] {
  const text = [d.title, d.description, d.body, ...d.social.map((p) => p.caption)].join('\n').toLowerCase();
  const found = VOICE_FLAGS.filter((w) => text.includes(w));
  if (/[\u2013\u2014]/.test(text)) found.push('dashes');
  return found;
}

async function sendApprovalEmail(mail: Mailer, id: string, token: string, d: Draft & { pillar: string }, waiting: number) {
  const link = (decision: string) => `${REVIEW_URL}?id=${id}&t=${token}&d=${decision}`;
  const low =
    waiting < LOW_TOPICS
      ? `<p style="background:#FBF0EF;border-radius:8px;padding:10px 14px;color:#6F2C28;">Only ${waiting} topics left in the queue. The Sunday research run will add more; if that run fails, this number will keep dropping.</p>`
      : '';
  const flags = voiceFlags(d);
  const flagNote = flags.length
    ? `<p style="background:#FBF0EF;border-radius:8px;padding:10px 14px;color:#6F2C28;">Voice check found: ${flags.map((f) => `"${escapeHtml(f)}"`).join(', ')}. Reject or reply with notes if it doesn't sound like you.</p>`
    : '';
  const body = `${flagNote}<p style="margin:0 0 6px;color:#5C6B7A;">${escapeHtml(PILLAR_NAMES[d.pillar])} · ${wordCount(d.body)} words · ${waiting} topics waiting</p>
<p style="margin:0 0 18px;">${escapeHtml(d.description)}</p>
${low}
<p style="margin:0 0 22px;">${button('Approve and publish', link('approve'), '#1E3A5F')}${button('Reject', link('reject'), '#8B3833')}</p>
<p style="margin:0 0 18px;font-size:14px;color:#5C6B7A;">Approved articles go live on the next Tuesday or Friday morning. You'll get the Facebook posts, with images, when it does.</p>
<hr style="border:none;border-top:1px solid #E8DFC6;margin:18px 0;">
<p style="margin:0 0 6px;font-weight:bold;color:#1E3A5F;">Banner: ${escapeHtml(d.banner.headline)}</p>
<p style="margin:0 0 18px;color:#5C6B7A;">${escapeHtml(d.banner.subline)}</p>
<div>${marked.parse(d.body)}</div>
<hr style="border:none;border-top:1px solid #E8DFC6;margin:18px 0;">
<h2 style="color:#1E3A5F;font-size:18px;">Facebook posts</h2>
${socialPreview(d.social)}`;
  await sendEmail(mail, `Approve? ${d.title}`, shell(escapeHtml(d.title), body));
}

// ----------------------------------------------------------------------------
// Handler

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const cronSecret = Deno.env.get('CRON_SECRET');
  const anthropicKey = Deno.env.get('ANTHROPIC_API_KEY');
  const brevoKey = Deno.env.get('BREVO_API_KEY');
  const approver = Deno.env.get('BLOG_APPROVER_EMAIL');
  if (!cronSecret || !anthropicKey || !brevoKey || !approver) return json(503, { error: 'not_configured' });
  const mail: Mailer = { key: brevoKey, to: approver };

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'bad_json' });
  }
  const action = String(body.action ?? '');
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  // Token actions, from the review page.
  if (action === 'review' || action === 'decide') {
    const id = String(body.id ?? '');
    const token = String(body.token ?? '');
    if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f]{48}$/.test(token)) return json(400, { error: 'bad_link' });
    const { data: row } = await db
      .from('blog_drafts')
      .select('id, title, status, token_hash, topic_id')
      .eq('id', id)
      .maybeSingle();
    if (!row || !timingSafeEqual(row.token_hash, await sha256(token))) return json(404, { error: 'not_found' });
    if (action === 'review') return json(200, { title: row.title, status: row.status });

    const decision = body.decision === 'approve' ? 'approved' : body.decision === 'reject' ? 'rejected' : null;
    if (!decision) return json(400, { error: 'bad_decision' });
    if (row.status !== 'pending') return json(409, { error: 'already_decided', status: row.status, title: row.title });
    await db.from('blog_drafts').update({ status: decision, decided_at: new Date().toISOString() }).eq('id', id);
    if (decision === 'rejected' && row.topic_id) {
      await db.from('blog_topics').update({ status: 'rejected' }).eq('id', row.topic_id);
    }
    return json(200, { status: decision, title: row.title });
  }

  // The art job on Tim's Mac. Its own secret, so the Mac never holds the
  // schedule's CRON_SECRET, and it can only read drafts and add images.
  if (action === 'art-queue' || action === 'art-upload' || action === 'art-status') {
    const artSecret = Deno.env.get('BLOG_ART_SECRET');
    if (!artSecret || !timingSafeEqual(req.headers.get('x-art-secret') ?? '', artSecret)) {
      return json(401, { error: 'unauthorized' });
    }
    try {
      if (action === 'art-queue') return json(200, { drafts: await artQueue(db, body.id) });
      if (action === 'art-status') {
        const status = { at: new Date().toISOString(), ok: body.ok === true, reason: String(body.reason ?? '').slice(0, 300) };
        const { error } = await db.storage
          .from(ART_BUCKET)
          .upload(MAC_STATUS, new TextEncoder().encode(JSON.stringify(status)), { contentType: 'application/json', upsert: true });
        if (error) throw new Error(`status: ${error.message}`);
        return json(200, { ok: true });
      }
      const id = String(body.id ?? '');
      const name = String(body.name ?? '');
      if (!/^[0-9a-f-]{36}$/.test(id) || !/^(raw|final)\/[a-z0-9-]+\.(jpg|png)$|^manifest\.json$/.test(name)) {
        return json(400, { error: 'bad_name' });
      }
      const bytes = Uint8Array.from(atob(String(body.base64 ?? '')), (c) => c.charCodeAt(0));
      if (!bytes.length || bytes.length > 4_000_000) return json(400, { error: 'bad_size' });
      const type = name.endsWith('.json') ? 'application/json' : name.endsWith('.png') ? 'image/png' : 'image/jpeg';
      const { error } = await db.storage.from(ART_BUCKET).upload(`${id}/${name}`, bytes, { contentType: type, upsert: true });
      if (error) throw new Error(`upload ${name}: ${error.message}`);
      return json(200, { ok: true });
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.error(`blog-pipeline ${action} failed: ${detail.slice(0, 500)}`);
      return json(500, { error: 'failed', detail: detail.slice(0, 300) });
    }
  }

  // Everything else is the schedule.
  if (!timingSafeEqual(req.headers.get('x-cron-secret') ?? '', cronSecret)) return json(401, { error: 'unauthorized' });
  const anthropic = new Anthropic({ apiKey: anthropicKey });

  try {
    if (action === 'research') return json(200, await research(db, anthropic));
    if (action === 'art-check') return json(200, await artCheck(db, mail));
    if (action === 'draft') return json(200, await draft(db, anthropic, mail));

    // Re-send the approval email for drafts still waiting on a decision, e.g.
    // after the email service refused the first send. The draft is already
    // written and saved, so this costs no Claude call. Only the hash of each
    // link token is stored, so a fresh token is issued (the old links stop
    // working).
    if (action === 'resend') {
      const { data: rows } = await db
        .from('blog_drafts')
        .select('id, slug, title, description, pillar, tags, body, banner, social')
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
        .limit(5);
      const waiting = await countWaiting(db);
      for (const row of rows ?? []) {
        const token = randomToken();
        await db.from('blog_drafts').update({ token_hash: await sha256(token) }).eq('id', row.id);
        await sendApprovalEmail(mail, row.id, token, row as Draft & { pillar: string }, waiting);
      }
      return json(200, { resent: (rows ?? []).length, waiting });
    }

    // Rewrite the newest pending draft on the same topic (e.g. after the voice
    // rules change), replace it in place and email it again with fresh links.
    if (action === 'redraft') {
      const { data: row } = await db
        .from('blog_drafts')
        .select('id, topic_id')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!row?.topic_id) return json(404, { error: 'no_pending_draft' });
      const { data: topic } = await db
        .from('blog_topics')
        .select('id, title, angle, pillar, cta')
        .eq('id', row.topic_id)
        .single();
      if (!topic) return json(404, { error: 'topic_missing' });
      const result = await writeArticle(anthropic, topic as Topic);
      const slug = await uniqueSlug(db, slugify(result.slug) ? result.slug : result.title, row.id);
      const token = randomToken();
      const { error } = await db
        .from('blog_drafts')
        .update({
          slug,
          title: result.title.trim(),
          description: result.description.trim(),
          tags: result.tags.slice(0, 6),
          body: result.body.trim(),
          banner: result.banner,
          social: result.social.slice(0, 5),
          token_hash: await sha256(token),
        })
        .eq('id', row.id);
      if (error) throw new Error(`saving the redraft failed: ${error.message}`);
      // The old pictures belong to the old text; the art job draws new ones.
      await clearArt(db, row.id);
      const waiting = await countWaiting(db);
      await sendApprovalEmail(mail, row.id, token, { ...result, slug, pillar: topic.pillar }, waiting);
      return json(200, { id: row.id, slug, words: wordCount(result.body), flags: voiceFlags(result) });
    }

    if (action === 'next') {
      const { data } = await db
        .from('blog_drafts')
        .select('id, slug, title, description, pillar, cta, tags, body, banner, social')
        .eq('status', 'approved')
        .order('decided_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      return json(200, { draft: data ?? null, art: data ? await finishedArt(db, data.id) : null });
    }

    if (action === 'published') {
      const id = String(body.id ?? '');
      const url = String(body.url ?? '');
      const images = Array.isArray(body.images) ? (body.images as Array<{ name: string; base64: string }>) : [];
      const { data: row } = await db
        .from('blog_drafts')
        .select('id, title, topic_id, social, status')
        .eq('id', id)
        .maybeSingle();
      if (!row) return json(404, { error: 'not_found' });
      if (row.status !== 'published') {
        const now = new Date().toISOString();
        await db.from('blog_drafts').update({ status: 'published', published_at: now }).eq('id', id);
        if (row.topic_id) await db.from('blog_topics').update({ status: 'used', used_at: now }).eq('id', row.topic_id);
      }
      const intro = `<p>Your new article is posted. It will be live at <a href="${escapeHtml(url)}">${escapeHtml(url)}</a> in a few minutes.</p>
<p>Below are this week's Facebook posts. The images are attached, named by post number. For each one: in Meta Business Suite, create a post on the Pawstructions Page, add the image(s), paste the caption, schedule it for the day shown (day 0 is today), and after it posts, add the first comment with the link.</p>`;
      await sendEmail(
        mail,
        `Blog posted: ${row.title}`,
        shell(escapeHtml(row.title), intro + socialPreview(row.social as Draft['social'], url)),
        images.slice(0, 20).map((img) => ({ name: img.name, content: img.base64 }))
      );
      return json(200, { ok: true });
    }

    return json(400, { error: 'unknown_action' });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error(`blog-pipeline ${action} failed: ${detail.slice(0, 500)}`);
    return json(500, { error: 'failed', detail: detail.slice(0, 300) });
  }
});
