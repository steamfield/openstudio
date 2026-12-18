/** Real bundled faces and generated drawings shared by the three mount consumers' font tests. */
import type { GalleryTypeId } from '@openstudio/core/chart-types/types';
import { isSupported } from '@openstudio/core/spec-kind';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { onTestFinished } from 'vitest';

/** A generated figure whose long title wraps differently in the fallback and bundled face. */
export function fontSpec(type: GalleryTypeId, family: string) {
  const project = chartProject(type, {
    // Narrow letters force a different line break from monospace on Linux and macOS.
    title:
      type === 'choropleth'
        ? 'Illinois cities fill the list of finalists'
        : 'Wide letters measure the changing shape of this title',
    subtitle: '',
    source: '',
    notes: '',
    byline: '',
    rows: 3,
    refine: 0,
    annotations: 0,
    ...(type === 'table'
      ? {
          table: dataTable([
            { State: 'Texas', 'Life expectancy': 2 },
            { State: 'Ohio', 'Life expectancy': 4 },
            { State: 'Iowa', 'Life expectancy': 6 },
          ]),
        }
      : {}),
  });
  if (!isSupported(project.spec)) throw new Error('Expected a supported generated spec.');
  const stack = `"${family}", monospace`;
  return {
    ...project.spec,
    ...(type === 'table' ? {} : { width: 320 }),
    animation: false as const,
    theme: {
      ...project.spec.theme,
      fonts: { family: stack },
      chrome: { title: { fontFamily: stack } },
    },
  };
}

export const bundledFaceUrl = new URL(
  '../../fonts/files/SourceSerif4-Variable.woff2',
  import.meta.url,
).href;

/** Register only after the fallback draw; use a unique family so another test cannot warm it. */
export async function loadLateFace(family: string) {
  const face = new FontFace(family, `url(${bundledFaceUrl})`, { weight: '200 900' });
  document.fonts.add(face);
  onTestFinished(() => {
    document.fonts.delete(face);
  });
  await face.load();
  await document.fonts.ready;
  return face;
}

/** All SVG text and mark geometry, excluding per-render ids and paint-server references. */
export function drawnGeometry(root: ParentNode) {
  return [...root.querySelectorAll('svg text, svg path, svg rect, svg line, svg circle')].map(
    (node) => [
      node.tagName,
      node.textContent,
      ...[
        'x',
        'y',
        'x1',
        'y1',
        'x2',
        'y2',
        'cx',
        'cy',
        'r',
        'd',
        'width',
        'height',
        'transform',
      ].map((name) => node.getAttribute(name)),
    ],
  );
}
