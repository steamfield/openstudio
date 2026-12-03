/**
 * The head script that sets `dark` or `light` on `<html>` before paint: the stored
 * choice, else the system preference. A class is always set while JavaScript runs,
 * so the toggle's state matches what is shown even when storage is blocked. It is
 * inlined as text, so astro.config.mjs can allow it in the CSP by its hash.
 */
export const themeScript = `(() => {
  let stored = null;
  try {
    stored = localStorage.getItem("theme");
  } catch {}
  const dark = stored ? stored === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.add(dark ? "dark" : "light");
})();`;
