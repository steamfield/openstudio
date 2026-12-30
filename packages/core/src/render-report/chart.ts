/** Summarizes the drawn chart and its geometry at a requested viewport. */
import {
  type ChartLayout,
  type ChartSpec,
  cssTokenDefault,
  getRepresentativeColor,
  type LegendLayout,
  type Mark,
  type ResolvedAnnotation,
  type ResolvedChrome,
  wrapText,
} from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { annotationsForLayout, unplacedAnnotationIds } from '../annotation-placement';
import { chartDiagnostics } from './chart-diagnostics';
import { labelWarnings } from './labels-overlap';
import type { MeasureText, ReportSize, SizeReport } from './report';

/** Counts wrapped lines and detects truncation in the chart text. */
export function chromeReport(chrome: ResolvedChrome, measure?: MeasureText): SizeReport['chrome'] {
  return (['eyebrow', 'title', 'subtitle', 'source', 'byline', 'footer'] as const).flatMap(
    (part) => {
      const element = chrome[part];
      if (!element) return [];
      const { text, style, maxWidth, maxLines } = element;
      // Match the renderer's em defaults and authored pixel overrides when counting lines.
      const em =
        part === 'title' || part === 'eyebrow'
          ? Number.parseFloat(cssTokenDefault(`--oc-${part}-tracking`, 'light'))
          : 0;
      const tracking = style.letterSpacing ?? em * style.fontSize;
      const measureRun: MeasureText | undefined = measure
        ? (run, size, weight, family) => measure(run, size, weight, family, 'normal', tracking)
        : undefined;
      const display = (element.prefix ?? '') + text;
      const lines = wrapText(
        part === 'eyebrow' ? display.toUpperCase() : display,
        style.fontSize,
        style.fontWeight,
        maxWidth,
        measureRun,
        style.fontFamily,
      ).length;
      return [{ part, text, lines, truncated: maxLines !== undefined && lines > maxLines }];
    },
  );
}

/** Collects the entries in all visible legends. */
export function legendReport(legends: readonly (LegendLayout | null)[]): SizeReport['legend'] {
  const entries = legends.flatMap((legend): string[] => {
    if (!legend) return [];
    switch (legend.type) {
      case 'categorical':
        return legend.entries.map(({ label }) => label);
      case 'gradient':
        return [legend.minLabel, legend.maxLabel, ...(legend.noData ? [legend.noData.label] : [])];
      case 'continuous':
        return [
          ...(legend.title ? [legend.title] : []),
          ...legend.ticks.map(({ label }) => label),
          ...(legend.noData ? [legend.noData.label] : []),
        ];
      case 'size':
        return [
          ...(legend.title ? [legend.title] : []),
          ...legend.circles.map(({ label }) => label),
        ];
    }
    return [];
  });
  return entries.length ? { entries } : null;
}

function markColor(mark: Mark): string {
  return 'fill' in mark ? getRepresentativeColor(mark.fill) : mark.stroke;
}

function seriesReport(chart: ChartSpec, layout: ChartLayout): SizeReport['series'] {
  const series = new Map<string, SizeReport['series'][number]>();
  const color = chart.encoding.color;
  const colorField =
    color && 'field' in color && (color.type === 'nominal' || color.type === 'ordinal')
      ? color.field
      : undefined;
  const marks = layout.facet ? layout.facet.panels.flatMap((panel) => panel.marks) : layout.marks;
  // Point overlays and area outlines depict data already counted by their paths.
  const pathRows = new Set(
    marks.flatMap((mark) => (mark.type === 'line' || mark.type === 'area' ? mark.data : [])),
  );
  const dataMarks = marks.filter((mark) => !(mark.type === 'point' && pathRows.has(mark.data)));
  for (const mark of dataMarks) {
    if (mark.type === 'line' && mark.markType === 'area') continue;
    const category = colorField && !Array.isArray(mark.data) ? mark.data[colorField] : undefined;
    const name =
      ('seriesKey' in mark ? mark.seriesKey : undefined) ??
      (category == null ? 'Series' : String(category));
    let item = series.get(name);
    if (!item) {
      const entry = layout.legends
        .flatMap((legend) => (legend?.type === 'categorical' ? legend.entries : []))
        .find(({ label }) => label === name);
      item = {
        name,
        color: entry?.color ?? markColor(mark),
        marks: 0,
        labelsDrawn: 0,
        labelsHidden: 0,
      };
      series.set(name, item);
    }
    item.marks += mark.type === 'line' || mark.type === 'area' ? mark.data.length : 1;
    if ('label' in mark && mark.label) {
      if (mark.label.visible) item.labelsDrawn++;
      else item.labelsHidden++;
    }
  }
  for (const label of layout.endpointLabels?.entries ?? []) {
    const item = series.get(label.seriesKey);
    if (item) item.labelsDrawn++;
  }
  return [...series.values()];
}

function annotationBox(annotation: ResolvedAnnotation): SizeReport['annotations'][number]['drawn'] {
  if (annotation.bounds) return annotation.bounds;
  if (annotation.rect) return annotation.rect;
  if (annotation.line) {
    const { start, end } = annotation.line;
    return {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    };
  }
  return annotation.label?.visible ? (annotation.label.bounds ?? null) : null;
}

/** A note whose saved anchor has no position in this drawing. */
export const UNPLACED_NOTE = 'Position is not on the chart axes.';

function annotationReport(chart: ChartSpec, layout: ChartLayout): SizeReport['annotations'] {
  const unplacedIds = new Set(unplacedAnnotationIds(chart, layout));
  const sources = layout.facet
    ? layout.facet.panels.map((panel) => ({
        annotations: panel.annotations,
        context: panel.header.text,
      }))
    : [{ annotations: layout.annotations, context: undefined }];
  return annotationsForLayout(chart, layout).flatMap((annotation, index) =>
    sources.map((source) => {
      const resolved = source.annotations.find((item) => item.specIndex === index);
      const footnoteIndex =
        resolved?.footnoteIndex ??
        (layout.facet
          ? undefined
          : layout.chrome.footnotes?.find((item) => item.specIndex === index)?.index);
      // Thinning retains the former callout bounds; they no longer describe drawn text.
      const drawn = resolved && footnoteIndex === undefined ? annotationBox(resolved) : null;
      const text =
        (annotation.type === 'text' ? annotation.text : annotation.label) || annotation.type;
      const context =
        source.context === undefined ? '' : `Panel ${JSON.stringify(source.context)}.`;
      if (drawn) return { index, text, drawn, ...(context ? { reason: context } : {}) };
      const unplaced =
        layout.unplacedAnnotations.includes(index) ||
        (!!annotation.id && unplacedIds.has(annotation.id));
      const reason =
        footnoteIndex !== undefined
          ? `Shown as footnote ${footnoteIndex}.`
          : unplaced
            ? UNPLACED_NOTE
            : 'Hidden at this size.';
      return {
        index,
        text,
        drawn: null,
        reason: context ? `${context} ${reason}` : reason,
      };
    }),
  );
}

function axesReport(layout: ChartLayout): SizeReport['axes'] {
  const sources: { axes: ChartLayout['axes']; context?: string }[] = layout.facet
    ? layout.facet.panels.map((panel) => ({ axes: panel.axes, context: panel.header.text }))
    : [{ axes: layout.axes }];
  return sources.flatMap(({ axes, context }) =>
    (['x', 'y', 'y2'] as const).flatMap((axis) => {
      const item = axes[axis];
      if (!item) return [];
      const title = context === undefined ? item.label : `${context}: ${item.label ?? axis}`;
      return [
        {
          axis,
          ...(title === undefined ? {} : { title }),
          tickLabels: item.ticks.map(({ label }) => label),
          ...(item.tickAngle === undefined ? {} : { angle: item.tickAngle }),
        },
      ];
    }),
  );
}

/**
 * Compiles a chart and checks its geometry at this viewport.
 * @throws {Error} When OpenChart cannot compile or diagnose the chart.
 */
export function chartReport(chart: ChartSpec, size: ReportSize, measure?: MeasureText) {
  const spec = structuredClone(chart);
  spec.width = size.width;
  spec.height = size.height;
  const layout = compileChart(spec, {
    width: size.width,
    height: size.height,
    ...(measure ? { measureText: measure } : {}),
  });
  const report: SizeReport = {
    size: { ...size },
    chrome: chromeReport(layout.chrome, measure),
    axes: axesReport(layout),
    series: seriesReport(chart, layout),
    legend:
      legendReport(layout.legends) ??
      (layout.endpointLabels?.entries.length ? { entries: [], directLabels: true } : null),
    annotations: annotationReport(chart, layout),
    checks: chartDiagnostics(chart, layout).map(({ code, severity, message, path, fix }) => ({
      code,
      severity,
      message,
      path,
      ...(fix
        ? {
            fix: {
              label: fix.label,
              changes: fix.changes.map(
                (change) =>
                  `${change.path} = ${JSON.stringify('value' in change ? change.value : undefined)}`,
              ),
            },
          }
        : {}),
    })),
  };
  report.checks.push(...labelWarnings(chart, layout));
  return { report, altText: layout.a11y.altText };
}
