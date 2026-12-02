import { Platform } from 'react-native';

/**
 * The brand faces on the web app: Nunito for headings, Source Sans 3 for
 * everything else. The static pages (build-site.js) already load these, and
 * the app used to ignore them and render in the system font, so a visitor saw
 * the type change under them the moment React mounted.
 *
 * The family assignment lives in global.css. This only makes sure the font
 * files are declared. They are served from our own domain (public/fonts),
 * not Google Fonts. Production's static pages already inline the same
 * @font-face rules (build-site.js FONTS), so the check below makes this a
 * no-op there; it matters in development and on any shell that lacks them.
 */
const HREF = '/fonts/fonts.css';

export function loadWebFonts() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (document.querySelector('link[rel="preload"][href^="/fonts/"]')) return;
  if (document.querySelector(`link[href="${HREF}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = HREF;
  document.head.appendChild(link);
}
