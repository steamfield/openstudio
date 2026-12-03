/**
 * The head script that sets `dark` or `light` on `<html>` before paint: the stored
 * choice, else the system preference. A class is always set while JavaScript runs,
 * so the toggle's state matches what is shown even when storage is blocked. It is
 * inlined as text, so astro.config.mjs can allow it in the CSP by its hash.
 */

/** Where the toggle keeps the reader's choice. Namespaced, since the editor shares this origin from phase 4. */
export const THEME_STORAGE_KEY = 'openstudio.site.theme';

/** The script's text, inlined in BaseLayout's head. */
export const themeScript = `(() => {
  let stored = null;
  try {
    stored = localStorage.getItem("${THEME_STORAGE_KEY}");
  } catch {}
  const dark = stored ? stored === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.add(dark ? "dark" : "light");
})();`;
