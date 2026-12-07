/** Reuse the landing refine chart and data without copying the sample. Runtime module, separate from metadata. */
import {
  adaptForLightLineStroke,
  isChartSpec,
  resolveSchemeName,
  resolveTheme,
} from '@opendata-ai/openchart-core';
import { refineStart } from '../../../components/landing/refine/refine-states';
import { highlightedSeries, seriesNames } from '../../../lib/studio-data';
import type { StudioProject } from '../../../lib/studio-demo';
import { demoContext, runOperation } from '../../../lib/studio-demo-operations';

/** Start on the landing's lines, with Highlight off and no recorded edits. */
export function start(): StudioProject {
  const result = runOperation(
    refineStart().history.project,
    { name: 'colors.setHighlight', input: { values: [] } },
    demoContext('highlight-start'),
  );
  if (!result.ok) throw new Error(`W8 could not prepare the refine chart: ${result.message}`);
  return result.project;
}

export function colorsOf(project: StudioProject) {
  const spec = project.spec;
  if (!isChartSpec(spec)) throw new Error('W8 needs the refine line chart.');
  const color = spec.encoding.color;
  const scheme = color && 'field' in color ? color.scale?.scheme : undefined;
  const palette =
    typeof scheme === 'string'
      ? resolveSchemeName(scheme)
      : resolveTheme(spec.theme).colors.categorical;
  if (!palette) throw new Error(`W8 could not read its palette: ${scheme}`);
  const series = seriesNames(project);
  return {
    series,
    highlighted: highlightedSeries(project),
    palette: typeof scheme === 'string' ? scheme : 'theme',
    // OpenChart adapts theme strokes for light paper; a chosen scheme keeps its authored colors.
    colors: series.map((name, index) => ({
      name,
      color:
        typeof scheme === 'string'
          ? palette[index % palette.length]
          : adaptForLightLineStroke(palette[index % palette.length]),
    })),
  };
}

export function chartDescription(project: StudioProject): string {
  const { highlighted, palette } = colorsOf(project);
  return `World energy mix by source, 2015 to 2022; ${
    highlighted.length
      ? `highlighting ${highlighted.join(' and ')}`
      : `${palette === 'teal' ? 'Teals' : 'theme'} palette`
  }`;
}
