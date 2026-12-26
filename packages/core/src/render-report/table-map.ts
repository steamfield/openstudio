/** Summarizes table and map layouts at the requested size. */
import type { GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap, compileTable } from '@opendata-ai/openchart-engine';
import { withheldColumns } from '../assistant/withheld';
import type { GeographyRef } from '../geography/types';
import { newProject, type StudioProject } from '../project';
import { overflowsPhone } from '../table/phone-fit';
import { chromeReport, legendReport } from './chart';
import { hiddenColumnWarnings } from './hidden-columns';
import { shownMapWarnings } from './map-warnings';
import type { MeasureText, ReportSize, SizeReport } from './report';

/**
 * Summarizes the table at this width, withholding private headings even in static images.
 * @throws {ProjectFormatError} When a standalone table has invalid total settings.
 * @throws {Error} When OpenChart cannot compile the table.
 */
export function tableReport(
  table: TableSpec,
  size: ReportSize,
  measure?: MeasureText,
  project: StudioProject = newProject(table),
  tableColumns?: number[],
) {
  const withheld = withheldColumns(project).rows;
  const spec = structuredClone(table);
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
    checks: hiddenColumnWarnings(spec, size.width, withheld),
    table: {
      columns: (tableColumns ?? layout.columns.map((_, index) => index)).flatMap((index) => {
        const column = layout.columns[index];
        if (withheld.has(column.key)) return [];
        const format = spec.columns[index].format;
        return [{ name: column.label, ...(format === undefined ? {} : { format }) }];
      }),
      rowsShown: layout.rows.length,
      rows: spec.data.length,
      overflowsPhone: overflowsPhone(structuredClone(table)),
    },
  };
  return { report, altText: layout.a11y.summary };
}

/**
 * Summarizes mapped regions, legends and geography warnings.
 * @throws {Error} When OpenChart cannot compile the map.
 */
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
  return {
    report,
    altText: layout.a11y.altText,
  };
}
