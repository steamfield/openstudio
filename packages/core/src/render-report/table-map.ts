import type { GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap, compileTable } from '@opendata-ai/openchart-engine';
import { isSymbolMap } from '../geography/predicates';
import { REGION_KEY_FIELD } from '../geography/types';
import { overflowsPhone } from '../table/phone-fit';
import { chromeReport, legendReport } from './chart';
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

/**
 * What OpenChart says about joining a map's rows to its regions. A symbol map keys its rows on
 * their row id only because OpenChart requires a key, so the join can never match and these say
 * nothing about the map; its symbols' own misses come as `UNMATCHED_POINT_KEYS`.
 */
const ROW_JOIN_WARNINGS: ReadonlySet<string> = new Set([
  'UNMATCHED_DATA_KEYS',
  'UNMATCHED_FEATURES',
]);

/**
 * The messages of the compile `warnings` worth showing for `map`: every one, except the row-join
 * warnings of a symbol map whose rows are not keyed on `Region id`.
 */
export function shownMapWarnings(
  map: GeoMapSpec,
  warnings: readonly { code: string; message: string }[],
): string[] {
  const joinsRowIds = isSymbolMap(map) && map.encoding.key?.field !== REGION_KEY_FIELD;
  return warnings
    .filter(({ code }) => !(joinsRowIds && ROW_JOIN_WARNINGS.has(code)))
    .map(({ message }) => message);
}

export function mapReport(map: GeoMapSpec, size: ReportSize, measure?: MeasureText) {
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
      warnings: shownMapWarnings(map, layout.warnings),
    },
  };
  return { report, altText: layout.a11y.altText };
}
