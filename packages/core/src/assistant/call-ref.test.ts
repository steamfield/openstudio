/** Checks every tool example against its complete expected chart-part metadata. */

import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import type { ChartRef } from '../chart-ref';
import { newProject } from '../project';
import { callRef } from './call-ref';
import { TOOL_SPECS } from './tool-specs/index';
import { assistantTools } from './tools';

const REF = {
  chrome_title: {
    kind: 'chrome',
    key: 'title',
  },
  axis_x: {
    kind: 'axis',
    axis: 'x',
  },
  axis_y: {
    kind: 'axis',
    axis: 'y',
  },
  series_Acme: {
    kind: 'series',
    name: 'Acme',
  },
  series_: {
    kind: 'series',
    name: '',
  },
  legend: {
    kind: 'legend',
  },
  series_North_West: {
    kind: 'series',
    name: 'North:West',
  },
  column_Rate: {
    kind: 'column',
    field: 'Rate',
  },
  column_Region: {
    kind: 'column',
    field: 'Region',
  },
  chrome_footer: {
    kind: 'chrome',
    key: 'footer',
  },
  annotation_new_note: {
    kind: 'annotation',
    id: 'new-note',
  },
  annotation_note_1: {
    kind: 'annotation',
    id: 'note-1',
  },
  annotation_note_2: {
    kind: 'annotation',
    id: 'note-2',
  },
  annotation_recession: {
    kind: 'annotation',
    id: 'recession',
  },
  chrome_source: {
    kind: 'chrome',
    key: 'source',
  },
} satisfies Record<string, ChartRef>;
const EXPECTED: Record<string, (ChartRef | undefined)[]> = {
  'document.rename': [REF.chrome_title, REF.chrome_title],
  'data.setColumnType': [undefined, undefined],
  'data.setFilter': [undefined, undefined],
  'data.clearFilter': [undefined, undefined],
  'data.setSummary': [undefined, undefined, undefined],
  'data.clearSummary': [undefined, undefined],
  'data.renameColumn': [undefined, undefined],
  'data.setColumnHidden': [undefined, undefined],
  'sequence.set': [undefined, undefined],
  'sequence.edit': [undefined, undefined],
  'sequence.remove': [undefined, undefined],
  'recipe.setFilter': [undefined, undefined],
  'recipe.clearFilter': [undefined, undefined],
  'recipe.derive': [undefined, undefined],
  'recipe.stack': [undefined, undefined],
  'recipe.setSort': [undefined, undefined],
  'recipe.removeStep': [undefined, undefined],
  'recipe.moveStep': [undefined, undefined],
  'chartType.choose': [undefined, undefined],
  'chartType.applyFirstSuggestion': [undefined, undefined],
  'columns.set': [undefined, undefined],
  'columns.setSmallMultiples': [undefined, undefined],
  'axis.setField': [REF.axis_x, REF.axis_y],
  'axis.setTitle': [REF.axis_y, REF.axis_x],
  'axis.setShown': [REF.axis_x, REF.axis_y],
  'axis.setFormat': [REF.axis_y, REF.axis_x, REF.axis_x],
  'axis.setZeroBaseline': [REF.axis_y, REF.axis_x, REF.axis_y],
  'axis.setIntervalEndpoint': [REF.axis_x, REF.axis_x],
  'labels.setEndpointLabels': [undefined, undefined],
  'labels.setDataLabels': [undefined, undefined, undefined],
  'mark.setSmallMultiples': [undefined, undefined],
  'sorting.setOrder': [REF.axis_x, REF.axis_y, REF.axis_x],
  'colors.setByValue': [undefined, undefined],
  'colors.setHighlightColor': [undefined, undefined],
  'colors.setField': [undefined, undefined],
  'colors.setSeriesColor': [REF.series_Acme, REF.series_, REF.series_Acme, REF.series_Acme],
  'colors.setPalette': [undefined, undefined],
  'colors.setSingleColor': [undefined, undefined],
  'colors.setHighlight': [undefined, undefined],
  'labels.setHighlightedOnly': [undefined, undefined],
  'labels.setEndpointAffixes': [undefined, undefined],
  'legend.setPosition': [REF.legend, REF.legend],
  'legend.setShown': [REF.legend, REF.legend],
  'labels.setFormat': [undefined, undefined, undefined, undefined],
  'labels.setPlacement': [undefined, undefined],
  'lines.setInterpolation': [undefined, undefined],
  'lines.setPoints': [undefined, undefined],
  'mark.setStack': [undefined, undefined],
  'bars.setSpacing': [undefined, undefined],
  'lines.setWidth': [undefined, undefined],
  'lines.setSeriesStyle': [REF.series_Acme, REF.series_, REF.series_North_West],
  'axis.setScaleType': [REF.axis_y, REF.axis_x],
  'axis.setTickStep': [REF.axis_y, REF.axis_x],
  'axis.setRange': [REF.axis_y, REF.axis_x, REF.axis_y],
  'axis.setTickCount': [REF.axis_x, REF.axis_y],
  'axis.setGrid': [REF.axis_x, REF.axis_y],
  'axis.setAffixes': [REF.axis_y, REF.axis_x],
  'axis.swap': [undefined, undefined],
  'table.setSearch': [undefined, undefined],
  'table.setRowsPerPage': [undefined, undefined],
  'table.setPhoneLayout': [undefined, undefined],
  'tableColumn.setHeading': [REF.column_Rate, REF.column_Rate],
  'tableColumn.setPriority': [REF.column_Rate, REF.column_Rate],
  'tableColumn.setSortable': [REF.column_Rate, REF.column_Rate],
  'tableColumn.setFormat': [REF.column_Rate, REF.column_Rate],
  'tableColumn.setCellVisualization': [REF.column_Rate, REF.column_Rate],
  'tableColumn.moveEarlier': [REF.column_Rate, REF.column_Rate],
  'map.setPlaceIdentifier': [undefined, undefined],
  'map.setFeatureIdentifier': [undefined, undefined],
  'map.setMeasure': [undefined, undefined],
  'map.setFormat': [undefined, undefined, undefined, undefined, undefined],
  'map.setPalette': [undefined, undefined, undefined],
  'map.setZoom': [undefined, undefined],
  'map.setGeography': [undefined, undefined],
  'map.setMatchColumns': [undefined, undefined],
  'map.assignRegion': [undefined, undefined],
  'map.ignorePlace': [undefined, undefined],
  'map.setColorScale': [undefined, undefined, undefined],
  'map.setSymbols': [undefined, undefined, undefined, undefined, undefined],
  'map.setTooltip': [undefined, undefined],
  'map.setKeys': [undefined, undefined, undefined],
  'tableColumn.setAlign': [REF.column_Rate, REF.column_Rate],
  'tableColumn.setWidth': [REF.column_Rate, REF.column_Rate],
  'table.setSort': [REF.column_Rate, undefined],
  'table.setStickyFirstColumn': [undefined, undefined],
  'table.setTotalRow': [undefined, undefined, undefined],
  'tableColumn.move': [REF.column_Rate, REF.column_Rate],
  'tableColumn.hide': [REF.column_Rate, REF.column_Rate],
  'table.showColumn': [REF.column_Rate, REF.column_Region],
  'text.set': [REF.chrome_title, REF.chrome_footer],
  'annotation.add': [
    REF.annotation_new_note,
    REF.annotation_new_note,
    REF.annotation_new_note,
    REF.annotation_new_note,
    REF.annotation_new_note,
    REF.annotation_new_note,
    REF.annotation_new_note,
  ],
  'annotation.remove': [REF.annotation_note_1, REF.annotation_note_2],
  'text.setAltText': [undefined, undefined],
  'annotation.update': [REF.annotation_note_1, REF.annotation_note_2, REF.annotation_recession],
  'tooltip.set': [undefined, undefined],
  'text.setSourceLink': [REF.chrome_source, REF.chrome_source],
  'layout.setMotion': [undefined, undefined],
  'layout.setLogo': [undefined, undefined],
  'layout.setWatermark': [undefined, undefined],
  'layout.setHeight': [undefined, undefined],
  'theme.setDarkMode': [undefined, undefined],
  'theme.setLocale': [undefined, undefined],
  // A size-specific change selects nothing: the inspector's selection is a part of the shared chart.
  'social.setNoteOffset': [undefined, undefined],
  'social.setLegendPosition': [undefined, undefined],
  'social.reset': [undefined, undefined, undefined],
};
const project = newProject({
  ...revenueSpec,
  annotations: [{ id: 'new-note', type: 'text', text: 'New note', x: 2024, y: 600 }],
});
describe('assistant call references', () => {
  for (const tool of assistantTools())
    it(`${tool.operation} maps every accepted input to its exact part`, () => {
      const inputs = TOOL_SPECS[tool.operation]?.examples.accepted ?? [];
      expect(Object.hasOwn(EXPECTED, tool.operation)).toBe(true);
      expect(inputs.map((input) => callRef({ name: tool.operation, input }, project))).toEqual(
        EXPECTED[tool.operation],
      );
    });
  it('malformed inputs have no target and direct series names retain blank categories', () => {
    expect(
      [null, '', {}, { ref: 'bad-ref' }, { ref: false }].map((input) =>
        callRef({ name: 'colors.setSeriesColor', input }, project),
      ),
    ).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(callRef({ name: 'lines.setSeriesStyle', input: { series: '' } }, project)).toEqual({
      kind: 'series',
      name: '',
    });
  });
});
