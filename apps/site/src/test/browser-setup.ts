/**
 * Loads what the landing page loads for every island before any browser test
 * mounts one: BaseLayout's layer order, then OpenChart's stylesheet, which
 * pages/index.astro imports once for the page. Without them a live chart lays
 * out as it never would on the page (an auto-height host grows on every draw,
 * the table loses its layout).
 *
 * Loads BaseLayout's self-hosted fonts before mounting, so text uses the same
 * faces as the page instead of each host's system fallbacks, and OpenChart's
 * code, so held-clock playback doesn't outrun the first chart's module load.
 *
 * Wires the faked network (`network.ts`) for every `site-browser` file.
 *
 * Then pins the scrollbar difference between test hosts.
 * Headless Chromium hides scrollbars everywhere, but where the system's bars
 * are classic (Linux CI) `scrollbar-gutter: stable` from global.css still
 * reserves 15px, which macOS's overlay bars and every phone don't. With no
 * scrollbars at all, a 390px viewport lays out 390px wide on every host.
 */
import { beforeAll } from 'vitest';
import { layerOrderStyle } from '../scripts/inline/layer-order';
import { wireBrowserNetwork } from './network';

wireBrowserNetwork();

const layerOrder = document.createElement('style');
layerOrder.textContent = layerOrderStyle;
document.head.prepend(layerOrder);
// A static CSS import runs before this module's body and would set the layer order first.
await import('@opendata-ai/openchart-vanilla/styles.css');
await import('../lib/fonts');
// The page has loaded OpenChart by the time a reader plays a demo. Load it here too, so a test
// that holds the clock and plays at once never races the first chart's module load in real time.
await import('@opendata-ai/openchart-vanilla');
// Load every registered face of the page families before the first measurement.
// Documents without page styles only register the faces; they do not use them.
beforeAll(async () => {
  const styles = getComputedStyle(document.documentElement);
  const families = ['--font-sans', '--font-display', '--font-mono']
    .map((property) =>
      styles.getPropertyValue(property).split(',')[0]?.trim().replaceAll(/['"]/g, ''),
    )
    .filter(Boolean);
  await Promise.all(
    [...document.fonts]
      .filter((face) => families.includes(face.family.replaceAll(/["']/g, '')))
      .map((face) => face.load()),
  );
});

const noScrollbars = document.createElement('style');
noScrollbars.textContent = '* { scrollbar-width: none; }';
document.head.append(noScrollbars);
