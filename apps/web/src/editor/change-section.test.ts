/** Pins whole inspector destinations for every exposed assistant tool. */
import { assistantTools } from '@openstudio/core/assistant/tools';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { describe, expect, it } from 'vitest';
import { changeSection } from './change-section';

const line = chartProject('line', { refine: 0 }).spec;

const EXPECTED: Record<string, ReturnType<typeof changeSection>> = {
  'social.setNoteOffset': { route: { name: 'visualize', tab: 'annotate' } },
  'social.setLegendPosition': { route: { name: 'visualize', tab: 'annotate' } },
  'social.reset': { route: { name: 'visualize', tab: 'annotate' } },
  'document.rename': { route: null },
  'data.setColumnType': { route: { name: 'data' } },
  'data.setFilter': { route: { name: 'data' } },
  'data.clearFilter': { route: { name: 'data' } },
  'data.setSummary': { route: { name: 'data' } },
  'data.clearSummary': { route: { name: 'data' } },
  'data.renameColumn': { route: { name: 'data' } },
  'data.setColumnHidden': { route: { name: 'data' } },
  'recipe.setFilter': { route: { name: 'data' } },
  'recipe.clearFilter': { route: { name: 'data' } },
  'recipe.stack': { route: { name: 'data' } },
  'recipe.setSort': { route: { name: 'data' } },
  'recipe.removeStep': { route: { name: 'data' } },
  'recipe.moveStep': { route: { name: 'data' } },
  'recipe.derive': { route: { name: 'data' } },
  'chartType.choose': { route: { name: 'visualize', tab: 'chart-type' } },
  'chartType.applyFirstSuggestion': { route: { name: 'visualize', tab: 'chart-type' } },
  'columns.set': { route: { name: 'visualize', tab: 'chart-type' } },
  'columns.setSmallMultiples': {
    route: { name: 'visualize', tab: 'chart-type' },
    section: 'small-multiples',
  },
  'axis.setField': { route: { name: 'visualize', tab: 'chart-type' } },
  'axis.setTitle': { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  'axis.setShown': { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  'axis.setFormat': { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  'axis.setZeroBaseline': { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  'axis.setIntervalEndpoint': { route: { name: 'visualize', tab: 'chart-type' } },
  'labels.setEndpointLabels': { route: { name: 'visualize', tab: 'refine' }, section: 'labels' },
  'labels.setDataLabels': { route: { name: 'visualize', tab: 'refine' }, section: 'labels' },
  'mark.setSmallMultiples': {
    route: { name: 'visualize', tab: 'chart-type' },
    section: 'small-multiples',
  },
  'sorting.setOrder': { route: { name: 'visualize', tab: 'refine' }, section: 'sorting' },
  'colors.setByValue': { route: { name: 'visualize', tab: 'refine' }, section: 'colors' },
  'colors.setHighlightColor': { route: { name: 'visualize', tab: 'refine' }, section: 'colors' },
  'colors.setField': { route: { name: 'visualize', tab: 'chart-type' } },
  'colors.setSeriesColor': { route: { name: 'visualize', tab: 'refine' }, section: 'colors' },
  'colors.setPalette': { route: { name: 'visualize', tab: 'refine' }, section: 'colors' },
  'colors.setSingleColor': { route: { name: 'visualize', tab: 'refine' }, section: 'colors' },
  'colors.setHighlight': { route: { name: 'visualize', tab: 'refine' }, section: 'colors' },
  'labels.setHighlightedOnly': { route: { name: 'visualize', tab: 'refine' }, section: 'labels' },
  'labels.setEndpointAffixes': { route: { name: 'visualize', tab: 'refine' }, section: 'labels' },
  'legend.setPosition': { route: { name: 'visualize', tab: 'refine' }, section: 'legend' },
  'legend.setShown': { route: { name: 'visualize', tab: 'refine' }, section: 'legend' },
  'labels.setFormat': { route: { name: 'visualize', tab: 'refine' }, section: 'labels' },
  'labels.setPlacement': { route: { name: 'visualize', tab: 'refine' }, section: 'labels' },
  'lines.setInterpolation': { route: { name: 'visualize', tab: 'refine' }, section: 'lines' },
  'lines.setPoints': { route: { name: 'visualize', tab: 'refine' }, section: 'lines' },
  'mark.setStack': { route: { name: 'visualize', tab: 'refine' } },
  'bars.setSpacing': { route: { name: 'visualize', tab: 'refine' }, section: 'bars' },
  'lines.setWidth': { route: { name: 'visualize', tab: 'refine' }, section: 'lines' },
  'lines.setSeriesStyle': { route: { name: 'visualize', tab: 'refine' }, section: 'lines' },
  'axis.setScaleType': { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  'axis.setTickStep': { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  'axis.setRange': { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  'axis.setTickCount': { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  'axis.setGrid': { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  'axis.setAffixes': { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  'axis.swap': { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  'table.setSearch': { route: { name: 'visualize', tab: 'refine' }, section: 'table' },
  'table.setRowsPerPage': { route: { name: 'visualize', tab: 'refine' }, section: 'table' },
  'table.setPhoneLayout': { route: { name: 'visualize', tab: 'refine' }, section: 'table' },
  'tableColumn.setHeading': {
    route: { name: 'visualize', tab: 'refine' },
    section: 'table-column',
  },
  'tableColumn.setPriority': {
    route: { name: 'visualize', tab: 'refine' },
    section: 'table-column',
  },
  'tableColumn.setSortable': {
    route: { name: 'visualize', tab: 'refine' },
    section: 'table-column',
  },
  'tableColumn.setFormat': { route: { name: 'visualize', tab: 'refine' }, section: 'table-column' },
  'tableColumn.setCellVisualization': {
    route: { name: 'visualize', tab: 'refine' },
    section: 'table-column',
  },
  'tableColumn.moveEarlier': {
    route: { name: 'visualize', tab: 'refine' },
    section: 'table-columns',
  },
  'map.setPlaceIdentifier': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.setFeatureIdentifier': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.setMeasure': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.setFormat': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.setPalette': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.setZoom': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.setGeography': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.setMatchColumns': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.assignRegion': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.ignorePlace': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.setColorScale': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.setSymbols': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.setTooltip': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'map.setKeys': { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  'tableColumn.setAlign': { route: { name: 'visualize', tab: 'refine' }, section: 'table-column' },
  'tableColumn.setWidth': { route: { name: 'visualize', tab: 'refine' }, section: 'table-column' },
  'table.setSort': { route: { name: 'visualize', tab: 'refine' }, section: 'table' },
  'table.setStickyFirstColumn': { route: { name: 'visualize', tab: 'refine' }, section: 'table' },
  'table.setTotalRow': { route: { name: 'visualize', tab: 'refine' }, section: 'table' },
  'tableColumn.move': { route: { name: 'visualize', tab: 'refine' }, section: 'table-columns' },
  'tableColumn.hide': { route: { name: 'visualize', tab: 'refine' }, section: 'table-columns' },
  'table.showColumn': { route: { name: 'visualize', tab: 'refine' }, section: 'table-columns' },
  'text.set': { route: { name: 'visualize', tab: 'annotate' }, section: 'text' },
  'annotation.add': { route: { name: 'visualize', tab: 'annotate' }, section: 'annotations' },
  'annotation.remove': { route: { name: 'visualize', tab: 'annotate' }, section: 'annotations' },
  'text.setAltText': { route: { name: 'visualize', tab: 'annotate' }, section: 'text' },
  'annotation.update': { route: { name: 'visualize', tab: 'annotate' }, section: 'annotations' },
  'tooltip.set': { route: { name: 'visualize', tab: 'annotate' }, section: 'tooltips' },
  'text.setSourceLink': { route: { name: 'visualize', tab: 'annotate' }, section: 'text' },
  'sequence.set': { route: { name: 'visualize', tab: 'layout' }, section: 'appearance' },
  'sequence.edit': { route: { name: 'visualize', tab: 'layout' }, section: 'appearance' },
  'sequence.remove': { route: { name: 'visualize', tab: 'layout' }, section: 'appearance' },
  'layout.setMotion': { route: { name: 'visualize', tab: 'layout' }, section: 'appearance' },
  'layout.setWatermark': { route: { name: 'visualize', tab: 'layout' }, section: 'footer' },
  'layout.setLogo': { route: { name: 'visualize', tab: 'layout' }, section: 'footer' },
  'layout.setHeight': { route: null },
  'theme.setDarkMode': { route: { name: 'visualize', tab: 'layout' }, section: 'appearance' },
  'theme.setLocale': { route: { name: 'visualize', tab: 'layout' }, section: 'output' },
};
describe('assistant operation destinations', () => {
  for (const tool of assistantTools())
    it(`${tool.operation} has its whole declared place`, () => {
      expect(Object.hasOwn(EXPECTED, tool.operation)).toBe(true);
      expect(changeSection(tool.operation, line)).toEqual(EXPECTED[tool.operation]);
    });
  it('targets Theme for library theme application outside the exposed tool set', () => {
    expect(changeSection('theme.apply', line)).toEqual({
      route: { name: 'visualize', tab: 'layout' },
      section: 'theme',
    });
  });
  it('lands each map operation on a choropleth on the Refine section that holds its control', () => {
    const operations = [
      'map.setGeography',
      'map.setMatchColumns',
      'map.assignRegion',
      'map.ignorePlace',
      'map.setMeasure',
      'map.setPalette',
      'map.setColorScale',
      'map.setTooltip',
      'map.setKeys',
      'map.setZoom',
    ] as const;
    const refine = { name: 'visualize', tab: 'refine' } as const;
    expect(
      operations.map((name) => changeSection(name, chartProject('choropleth', { refine: 0 }).spec)),
    ).toEqual([
      { route: refine, section: 'geography' },
      { route: refine, section: 'geography' },
      { route: refine, section: 'match' },
      { route: refine, section: 'match' },
      { route: refine, section: 'color' },
      { route: refine, section: 'color' },
      { route: refine, section: 'color' },
      { route: refine, section: 'readers' },
      { route: refine, section: 'readers' },
      { route: refine, section: 'readers' },
    ]);
  });
  it('lands each map operation on a symbol map placed on regions on the section that holds its control', () => {
    const operations = [
      'map.setGeography',
      'map.setMatchColumns',
      'map.assignRegion',
      'map.ignorePlace',
      'map.setSymbols',
      'map.setTooltip',
      'map.setKeys',
      'map.setZoom',
    ] as const;
    const spec = chartProject('symbolMap', { refine: 0 }).spec;
    const refine = { name: 'visualize', tab: 'refine' } as const;
    expect(operations.map((name) => changeSection(name, spec))).toEqual([
      { route: refine, section: 'geography' },
      { route: refine, section: 'geography' },
      { route: refine, section: 'match' },
      { route: refine, section: 'match' },
      { route: refine, section: 'symbols' },
      { route: refine, section: 'readers' },
      { route: refine, section: 'readers' },
      { route: refine, section: 'readers' },
    ]);
  });
  it('keeps a legacy map, keyed on its own ids, on its one map section', () => {
    // Historical map sample has legacy own-id geography, unlike generated bundled maps.
    const legacy = referencePatterns.find(({ id }) => id === 'map')?.spec;
    if (!legacy || !('type' in legacy) || legacy.type !== 'map')
      throw new Error('Missing the map sample.');
    expect(
      (['map.setMeasure', 'map.setPalette', 'map.ignorePlace'] as const).map((name) =>
        changeSection(name, legacy),
      ),
    ).toEqual([
      { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
      { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
      { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
    ]);
  });
  it('unknown and inherited area names do not navigate', () => {
    expect(
      (
        [
          'unknown.edit',
          'constructor.edit',
          'referenceLine.add',
          'range.add',
          'endLabel.set',
        ] as const
      ).map((name) => changeSection(name, line)),
    ).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});
