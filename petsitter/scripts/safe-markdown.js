/**
 * Safe renderer rules for `marked`, used by build-site.js for blog posts.
 *
 * Posts are drafted by a model before Tim approves them, and they are served
 * on pawstructions.com, where the app keeps its sign-in session. So nothing in
 * a post may run script:
 *  - raw HTML is shown as text, never executed;
 *  - links only keep http(s), mailto, tel and relative targets (a
 *    javascript: or data: link is shown as plain text);
 *  - image alt and title text is attribute-escaped (marked 15 does not), and
 *    images only load from http(s) or relative URLs.
 *
 * supabase/functions/blog-pipeline/index.ts has a copy of these rules for the
 * approval email, because Edge Functions cannot import from petsitter/. Keep
 * the two in step.
 */

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// What the browser would see as the scheme: entities decoded, and the
// whitespace and control characters it ignores removed.
function normalizedScheme(href) {
  const decoded = String(href ?? '')
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;|&newline;/gi, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000- \u007f-\u009f]/g, '')
    .toLowerCase();
  const m = decoded.match(/^([a-z][a-z0-9+.-]*):/);
  // A colon after the first / ? or # is part of a relative path, not a scheme.
  if (!m || /[/?#]/.test(decoded.slice(0, m[0].length - 1))) return null;
  return m[1];
}

function safeUrl(href, allowed) {
  if (href == null || href === '') return null;
  const scheme = normalizedScheme(href);
  return scheme === null || allowed.includes(scheme) ? String(href) : null;
}

const LINK_SCHEMES = ['http', 'https', 'mailto', 'tel'];
const IMAGE_SCHEMES = ['http', 'https'];

const renderer = {
  html({ text }) {
    return escapeHtml(text);
  },
  link({ href, title, tokens }) {
    const text = this.parser.parseInline(tokens);
    const url = safeUrl(href, LINK_SCHEMES);
    if (!url) return text;
    return `<a href="${escapeHtml(url)}"${title ? ` title="${escapeHtml(title)}"` : ''}>${text}</a>`;
  },
  image({ href, title, text }) {
    const url = safeUrl(href, IMAGE_SCHEMES);
    if (!url) return escapeHtml(text);
    return `<img src="${escapeHtml(url)}" alt="${escapeHtml(text)}"${title ? ` title="${escapeHtml(title)}"` : ''}>`;
  },
};

module.exports = { renderer, safeUrl };
