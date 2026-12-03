/**
 * The cascade layer order, written inline at the top of every page's head. A page's
 * own CSS bundle can load ahead of the layout's, and the minifier drops the bare
 * `@layer` statement from global.css, so whichever file names a layer first would
 * otherwise decide the order (components below the base reset). It is inlined as
 * text, so astro.config.mjs can allow it in the CSP by its hash.
 */
export const layerOrderStyle = '@layer theme, base, sf, components, utilities;';
