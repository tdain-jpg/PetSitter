import pricing from '../pricing.json';

/**
 * Price wording, from the one file that holds the numbers (src/pricing.json,
 * also read by scripts/build-site.js for the static pages).
 *
 * Before this the amounts were typed out by hand in about twenty places
 * across the app and the static site, with a comment asking whoever changed
 * them to find every copy. This changes words only: what Stripe charges and
 * how many free trips the database allows are set there.
 */
export const PLUS = pricing.plus;
export const PRO = pricing.pro;
export const FREE_TRIPS = pricing.freeSitterTripsPerYear;

/** "$3 a month or $24 a year" */
export const PLUS_PRICE = `$${PLUS.month} a month or $${PLUS.year} a year`;
/** "$9 a month or $79 a year" */
export const PRO_PRICE = `$${PRO.month} a month or $${PRO.year} a year`;
