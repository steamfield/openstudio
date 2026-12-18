/**
 * The data section's build-time stills: the end project drawn by `staticSvg` at both desktop
 * paper widths (DATA_STILLS), the phone paper and the compact phone paper below 40rem. Data.astro
 * renders these into the island's slot and the browser test reads the same list, so a size
 * changed here is what the test sees.
 */
import { DATA_STILLS } from '../../../landing/data';
import { type StaticSvgOptions, type StudioProject, staticSvg } from '../../../lib/studio-demo';
import { DATA_COMPACT_PHONE_STILL, DATA_PHONE_STILL } from './DataDemo';

/** One still: the `data-still` id DataDemo's CSS picks it by, and its SVG markup. */
export type DataStill = { id: string; svg: string };

/** Draws `project` at every still size, in the order Data.astro places them. */
export function dataStills(
  project: StudioProject,
  measureText: NonNullable<StaticSvgOptions['measureText']>,
): DataStill[] {
  const desktop = DATA_STILLS.map(({ id, width, height }) => ({
    id,
    svg: staticSvg(project, {
      measureText,
      width,
      height,
      darkMode: 'page',
      idPrefix: `data-${id}`,
    }),
  }));
  // The phone stills leave room for the chart's chrome inside their paper height.
  const phones = [
    { id: 'phone', size: DATA_PHONE_STILL },
    { id: 'compact-phone', size: DATA_COMPACT_PHONE_STILL },
  ].map(({ id, size }) => ({
    id,
    svg: staticSvg(project, {
      measureText,
      darkMode: 'page',
      width: size.width,
      height: size.height,
      chromeLayout: 'subtract',
      idPrefix: `data-${id}`,
    }),
  }));
  return [...desktop, ...phones];
}
