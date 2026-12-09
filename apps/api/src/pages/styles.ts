/** Light account-page tokens, public font faces and form styles, independent of editor assets. */

/** The complete inline stylesheet shared by every account page. */
export const PAGE_CSS: string = `@font-face {
  font-family: "Schibsted Grotesk Variable";
  src: url("/_pages/fonts/SchibstedGrotesk-Variable.woff2") format("woff2");
  font-weight: 400 900;
  font-display: swap;
}
@font-face {
  font-family: "Newsreader Variable";
  src: url("/_pages/fonts/Newsreader-Variable.woff2") format("woff2");
  font-weight: 200 800;
  font-display: swap;
}
@font-face {
  font-family: "IBM Plex Mono";
  src: url("/_pages/fonts/IBMPlexMono-Regular.woff2") format("woff2");
  font-weight: 400;
  font-display: swap;
}
:root {
  /* Color: light */
  --canvas: #ffffff;
  --panel: #f6f6f4;
  --ink: #101010;
  --ink-2: #3d3d3a;
  --muted: #6b6b66;
  --line: #e3e3de;
  --line-control: #8c8c86;
  --line-strong: #101010;
  --accent: #07798d;
  --accent-ink: #ffffff;
  --accent-wash: #e1eff1;
  --danger: #b42318;
  --warning: #8a5a00;
  /* Syntax: color only, separate from actions and notices. */
  --syntax-keyword: #655080;
  --syntax-string: #386444;
  --syntax-literal: #3f5982;
  /* A color swatch's edge: translucent ink, so it shows on light and dark chart colors alike. */
  --swatch-edge: color-mix(in oklab, var(--ink) 28%, transparent);
  /* The flat ink a modal dialog lays over the page. */
  --scrim: color-mix(in oklab, var(--ink) 40%, transparent);

  /* The OpenStudio mark only (OpenChart's mark colors). Not for chrome. */
  --brand-bar: #3d6fe0;
  --brand-point: #e8a23a;
  --brand-arc: #d1458f;
  --brand-area: #0a9cb5;

  /* Type families */
  --font-sans: "Schibsted Grotesk Variable", ui-sans-serif, system-ui, sans-serif;
  --font-display: "Newsreader Variable", Georgia, "Times New Roman", serif;
  --font-mono: "IBM Plex Mono", ui-monospace, "SF Mono", Menlo, monospace;
  /* The default chart theme's font, set only on the element OpenChart renders into. */
  --font-chart: "Inter Variable", Inter, system-ui, sans-serif;

  /* Type styles, as font shorthands: weight size/line-height family */
  --type-headline: 500 28px / 34px var(--font-display);
  --type-headline-small: 500 20px / 26px var(--font-display);
  --type-heading: 600 16px / 22px var(--font-sans);
  --type-body-large: 400 14px / 20px var(--font-sans);
  --type-body: 400 13px / 18px var(--font-sans);
  --type-body-strong: 600 13px / 18px var(--font-sans);
  --type-label: 400 12px / 16px var(--font-sans);
  --type-label-strong: 600 12px / 16px var(--font-sans);
  --type-caption: 500 11px / 14px var(--font-sans);
  --type-data: 400 12px / 16px var(--font-mono);
  --type-code: 400 12px / 18px var(--font-mono);
  --tracking-headline: -0.01em;
  --tracking-brand: -0.025em;

  /* Spacing */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-6: 24px;
  --space-8: 32px;

  /* Radius */
  --radius-none: 0;
  --radius-xs: 2px;

  /* Shadow: menus, popovers and dialogs only */
  --shadow-overlay: 0 12px 32px -12px rgb(0 0 0 / 0.28);
  /* The selected inspector section's bottom rule, drawn inside its head. */
  --section-mark: inset 0 -1px 0 var(--accent);

  /* Sizes */
  --control-h: 28px;
  --control-h-touch: 44px;
  --icon: 16px;
  --topbar-h: 48px;
  --inspector-w: 320px;
  /* The model picker's popover, wider than the dock so names and prices fit on one row. */
  --picker-w: 400px;
  --desk-w: 1024px;
  /* A map chart's height; maps have no intrinsic height of their own. */
  --map-h: 500px;
  /* The line length of prose set apart on the desk, such as the empty-state copy. */
  --measure: 44ch;
  /* The focus outline's width, and its offset from the element's edge. */
  --focus-ring: 2px;

  /* Motion */
  --ease: ease-out;
  --duration-fast: 120ms;
  --duration: 160ms;
  --duration-slow: 200ms;
  /* How long a field the assistant just changed holds its flash before fading. */
  --change-hold: 1s;
  /* One cycle of the working indicator's pulse. */
  --pulse: 1.2s;
}

* { box-sizing: border-box; }
body { margin: 0; background: var(--canvas); color: var(--ink); font: var(--type-body); }
h1, p { margin: 0; }
header { height: var(--topbar-h); padding: 0 var(--space-6); display: flex; align-items: center; border-bottom: 1px solid var(--line-strong); }
.brand { display: inline-flex; align-items: center; gap: var(--space-2); font: var(--type-body-large); font-weight: 700; letter-spacing: var(--tracking-brand); }
.brand svg, .notice svg { width: var(--icon); height: var(--icon); flex-shrink: 0; }
main { max-width: var(--measure); margin: calc(var(--space-8) * 2) auto; padding-bottom: var(--space-8); width: calc(100% - var(--space-6) * 2); }
h1 { font: var(--type-headline); letter-spacing: var(--tracking-headline); margin-bottom: var(--space-2); overflow-wrap: anywhere; }
p { color: var(--ink-2); overflow-wrap: anywhere; }
.lede { margin-bottom: var(--space-6); }
form { display: grid; gap: var(--space-4); }
.field { display: grid; gap: var(--space-1); min-width: 0; }
label { font: var(--type-label); }
input { width: 100%; min-width: 0; height: var(--control-h); border: 1px solid var(--line-control); border-radius: var(--radius-xs); padding: 0 var(--space-2); background: var(--canvas); color: var(--ink); font: var(--type-body); }
input:hover { border-color: var(--line-strong); }
input[aria-invalid="true"] { border: 2px solid var(--danger); }
#code, code { font: var(--type-data); }
.help, .error, .action-status { font: var(--type-caption); }
.help, .action-status { color: var(--muted); }
.error { color: var(--danger); }
hr { border: 0; border-top: 1px solid var(--line); margin: 0; width: 100%; }
.actions { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }
button { flex-shrink: 0; height: var(--control-h); border: 1px solid var(--accent); border-radius: var(--radius-xs); padding: 0 var(--space-3); background: var(--accent); color: var(--accent-ink); font: var(--type-label); cursor: pointer; }
button:hover { background: var(--ink); border-color: var(--ink); }
input:disabled, button:disabled { color: var(--muted); background: var(--panel); border-color: var(--line); cursor: not-allowed; }
:focus-visible { outline: var(--focus-ring) solid var(--accent); outline-offset: var(--focus-ring); }
.footer { margin-top: var(--space-4); }
a { color: var(--ink); text-underline-offset: var(--space-1); }
a:hover { color: var(--accent); }
.notice { border-top: 1px solid var(--line-strong); border-bottom: 1px solid var(--line); padding: var(--space-3) 0; margin-bottom: var(--space-6); display: grid; gap: var(--space-2); }
.notice-title { display: flex; align-items: center; gap: var(--space-2); font: var(--type-body-strong); color: var(--ink); }
.notice-danger .notice-title { color: var(--danger); }
.identity { color: var(--ink); }
[hidden] { display: none; }
.working { display: inline-flex; gap: var(--space-1); margin-right: var(--space-2); }
.working i { width: var(--space-1); height: var(--space-1); background: currentColor; animation: pulse var(--pulse) infinite; }
.working i:nth-child(2) { animation-delay: var(--duration); }
.working i:nth-child(3) { animation-delay: calc(var(--duration) * 2); }
@keyframes pulse { 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .working i { animation: none; } }
@media (pointer: coarse) { :root { --control-h: var(--control-h-touch); } }
`;
