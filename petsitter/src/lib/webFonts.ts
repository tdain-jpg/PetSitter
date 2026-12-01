import { Platform } from 'react-native';

/**
 * The brand faces on the web app: Nunito for headings, Source Sans 3 for
 * everything else. The static pages (build-site.js) already load these, and
 * the app used to ignore them and render in the system font, so a visitor saw
 * the type change under them the moment React mounted.
 *
 * The family assignment lives in global.css. This only makes sure the font
 * files are requested. Production's index.html already carries the same link
 * (build-site.js FONTS), so the check below makes this a no-op there; it
 * matters in development and on any shell that lacks it.
 */
const HREF =
  'https://fonts.googleapis.com/css2?family=Nunito:wght@700;800&family=Source+Sans+3:wght@400;600&display=swap';

export function loadWebFonts() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (document.querySelector('link[href*="fonts.googleapis.com/css2?family=Nunito"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = HREF;
  document.head.appendChild(link);
}
