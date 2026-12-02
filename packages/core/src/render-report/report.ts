import type { CompileOptions } from '@opendata-ai/openchart-core';
import type { StudioProject } from '../project';
import { chartOf, mapOf } from '../spec-kind';
import type { PaletteFlag } from '../theme/checks';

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
  legend: { entries: string[] } | null;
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

/** Phase 1 placeholder; the report lane supplies layout facts. */
export function renderReport(
  project: StudioProject,
  _sizes: readonly ReportSize[],
  _measure?: MeasureText,
): RenderReport {
  let kind: RenderReport['kind'] = 'table';
  if (chartOf(project.spec)) kind = 'chart';
  if (mapOf(project.spec)) kind = 'map';
  return { kind, estimated: true, sizes: [], paletteFlags: [], fallbackFonts: [] };
}
