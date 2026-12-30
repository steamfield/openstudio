/** Renders an editor project through the SVG exporter and the standalone embed runtime. */
import { embedDocument } from '@openstudio/core/embed-document';
import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import type { StudioProject } from '@openstudio/core/project';
import { startEmbed } from '@openstudio/embed/runtime';
import { onTestFinished } from 'vitest';
import { withImage } from './image-export';

/** Draws both published copies at tablet width.
 * @throws {Error} When either output cannot be rendered.
 */
export async function publishedCopies(project: StudioProject, darkMode: 'off' | 'force' = 'off') {
  const svg = await withImage(
    project.spec,
    DEFAULT_IMAGE_OPTIONS,
    768,
    new AbortController().signal,
    { darkMode },
    (mounted) => mounted.export({ format: 'svg', scale: 1 }),
  );
  if (typeof svg !== 'string') throw new Error('Expected an SVG export.');
  const image = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const host = document.createElement('div');
  host.id = 'openstudio-embed';
  const script = document.createElement('script');
  script.type = 'application/json';
  script.id = 'openstudio-chart';
  script.textContent = JSON.stringify(embedDocument(project, { runtime: 'test', width: 768 }));
  document.body.append(host, script);
  onTestFinished(() => {
    host.remove();
    script.remove();
  });
  const stop = await startEmbed();
  onTestFinished(stop);
  return { image, host };
}
