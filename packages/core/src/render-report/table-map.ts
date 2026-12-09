import type { GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap, compileTable } from '@opendata-ai/openchart-engine';
import { drawnMapDescription } from '../geography/drawn-description';
import type { GeographyRef } from '../geography/types';
import { overflowsPhone } from '../table/phone-fit';
import { chromeReport, legendReport } from './chart';
import { shownMapWarnings } from './map-warnings';
import type { MeasureText, ReportSize, SizeReport } from './report';

export function tableReport(table: TableSpec, size: ReportSize, measure?: MeasureText) {
  const spec = { ...structuredClone(table), width: size.width, height: size.height };
  const layout = compileTable(spec, {
    width: size.width,
    height: size.height,
    ...(measure ? { measureText: measure } : {}),
  });
  const report: SizeReport = {
    size: { ...size },
    chrome: chromeReport(layout.chrome, measure),
    axes: [],
    series: [],
    legend: null,
    annotations: [],
    checks: [],
    table: {
      columns: layout.columns.map((column) => {
        const format = spec.columns.find(({ key }) => key === column.key)?.format;
        return { name: column.label, ...(format === undefined ? {} : { format }) };
      }),
      rowsShown: layout.rows.length,
      rows: spec.data.length,
      overflowsPhone: overflowsPhone(structuredClone(table)),
    },
  };
  return { report, altText: layout.a11y.summary };
}

export function mapReport(
  map: GeoMapSpec,
  geography: GeographyRef | undefined,
  size: ReportSize,
  measure?: MeasureText,
) {
  const spec = { ...structuredClone(map), width: size.width, height: size.height };
  const layout = compileGeoMap(spec, {
    width: size.width,
    height: size.height,
    ...(measure ? { measureText: measure } : {}),
  });
  const report: SizeReport = {
    size: { ...size },
    chrome: chromeReport(layout.chrome, measure),
    axes: [],
    series: [],
    legend: legendReport([
      layout.continuousLegend,
      layout.categoricalLegend,
      layout.pointCategoricalLegend,
      layout.pointContinuousLegend,
      layout.pointSizeLegend,
    ]),
    annotations: [],
    checks: [],
    map: {
      regions: layout.features.length,
      warnings: shownMapWarnings(map, layout.warnings, geography),
    },
  };
  return { report, altText: drawnMapDescription(map, layout.a11y.altText, layout.features.length) };
}
