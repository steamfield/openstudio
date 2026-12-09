import type { CompileOptions } from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import type { StudioProject } from '../project';
import { chartOf, mapOf, tableOf } from '../spec-kind';
import { type PaletteFlag, paletteFlags } from '../theme/checks';
import { chartReport } from './chart';
import { mapReport, tableReport } from './table-map';

export type MeasureText = NonNullable<CompileOptions['measureText']>;

export interface ReportSize {
  id: 'chart' | 'phone';
  width: number;
  height: number;
}

export interface RenderReport {
  kind: 'chart' | 'table' | 'map';
  estimated: boolean;
  fallbackFonts: { wanted: string; drawn: string }[];
  altText?: string;
  sizes: SizeReport[];
  paletteFlags: PaletteFlag[];
  failure?: { message: string; problems: string[] };
}

export interface SizeReport {
  size: ReportSize;
  chrome: {
    part: 'eyebrow' | 'title' | 'subtitle' | 'source' | 'byline' | 'footer';
    text: string;
    lines: number;
    truncated: boolean;
  }[];
  axes: { axis: 'x' | 'y' | 'y2'; title?: string; tickLabels: string[]; angle?: number }[];
  series: {
    name: string;
    color: string;
    marks: number;
    labelsDrawn: number;
    labelsHidden: number;
  }[];
  legend: { entries: string[]; directLabels?: true } | null;
  annotations: {
    index: number;
    text: string;
    drawn: { x: number; y: number; width: number; height: number } | null;
    reason?: string;
  }[];
  checks: {
    code: string;
    severity: 'info' | 'warning' | 'error';
    message: string;
    path: string;
    fix?: { label: string; changes: string[] };
  }[];
  table?: {
    columns: { name: string; format?: string }[];
    rowsShown: number;
    rows: number;
    overflowsPhone: boolean;
  };
  map?: { regions: number; warnings: string[] };
}

/** Compile independent layouts without changing the project. Refusals become report failures. */
export function renderReport(
  project: StudioProject,
  sizes: readonly ReportSize[],
  measure?: MeasureText,
): RenderReport {
  const chart = chartOf(project.spec);
  const table = tableOf(project.spec);
  const map = mapOf(project.spec);
  const report: RenderReport = {
    kind: chart ? 'chart' : map ? 'map' : 'table',
    estimated: measure === undefined,
    sizes: [],
    paletteFlags: [],
    fallbackFonts: [],
  };
  let problems: string[] = [];
  try {
    problems = validateSpec(project.spec).errors.map(({ message }) => message);
    if (problems.length) {
      report.failure = { message: problems[0], problems };
      return report;
    }
    if (chart) report.paletteFlags = paletteFlags(chart.theme?.colors);
    const compiled = sizes.map((size) => {
      if (chart) return chartReport(chart, size, measure);
      if (table) return tableReport(table, size, measure);
      if (map) return mapReport(map, project.geography, size, measure);
      throw new Error('Unsupported visualization kind.');
    });
    report.sizes = compiled.map(({ report }) => report);
    report.altText = compiled.find(({ report }) => report.size.id === 'chart')?.altText;
    if (chart) report.paletteFlags = flagsInUse(report.paletteFlags, chart.theme?.colors, report);
  } catch (error) {
    report.failure = {
      message: error instanceof Error ? error.message : String(error),
      problems,
    };
  }
  return report;
}

/** Keep only flags about palette colors some series draws; the rest cannot affect this chart. */
function flagsInUse(
  flags: PaletteFlag[],
  colors: Parameters<typeof paletteFlags>[0],
  report: RenderReport,
): PaletteFlag[] {
  const drawn = new Set(
    report.sizes.flatMap((size) => size.series.map(({ color }) => color.toLowerCase())),
  );
  const palette = resolveTheme({ colors }).colors.categorical;
  const used = (index: number) => drawn.has(palette[index]?.toLowerCase() ?? '');
  return flags.filter(
    (flag) => used(flag.index) && (flag.kind !== 'similar' || used(flag.partner)),
  );
}
