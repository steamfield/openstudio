/** Complete control tables, grouped by inspector destination. */
import type { OperationName } from '@openstudio/core/operations/types';
/** An editable control and its complete expected value. */
export type Check = {
  role:
    | 'absent'
    | 'row'
    | 'text'
    | 'textbox'
    | 'checkbox'
    | 'switch'
    | 'radio'
    | 'combobox'
    | 'slider'
    | 'button';
  name: string;
  value: string | boolean;
  scope?: { role: 'group' | 'grid' | 'radiogroup'; name: string | RegExp };
};

/**
 * The rows that press their change a second time from another Visualize tab. The press has to
 * bring its destination back (route, tab and section) and each mark consumer has to show the new
 * mark (and its `ref`) on a panel that was hidden when the mark arrived. Visualize panels stay
 * mounted across tab switches, so this is not a remount check. One row per consumer, per ref
 * kind, and per non-Visualize route is enough; every other row stops after the first pass.
 */
export const SECOND_PASS: ReadonlySet<OperationName> = new Set<OperationName>([
  'data.setFilter', // the Data route
  'layout.setHeight', // the null route: the Height field sits in the canvas toolbar
  'layout.setMotion', // LayoutTab
  'columns.setSmallMultiples', // ColumnsSection
  'axis.setTitle', // RefineSections, with an axis ref
  'legend.setPosition', // RefineSections, with the legend ref
  'lines.setSeriesStyle', // RefineSections, with a series ref
  'annotation.update', // AnnotateTab, with an annotation ref
  'text.set', // AnnotateTab, with a chrome ref
  'tableColumn.setHeading', // TableRefine, with a column ref
  'map.setKeys', // MapRefine
  'map.setPalette', // LegacyMapRefine
]);

/** The data destination control cases. */
export const dataChecks: Partial<Record<OperationName, Check[]>> = {
  'data.setColumnType': [
    { role: 'button', name: 'Rate column, Number. Open column menu', value: 'Rate' },
  ],
  'data.setFilter': [
    { role: 'button', name: 'Region Filter field', value: 'Region' },
    { role: 'button', name: 'North Keep value', value: 'North' },
  ],
  'data.clearFilter': [{ role: 'button', name: 'All rows Filter field', value: 'All rows' }],
  'data.setSummary': [
    { role: 'button', name: 'Mean Summary', value: 'Mean' },
    { role: 'button', name: 'Rate Summarize field', value: 'Rate' },
  ],
  'data.clearSummary': [
    {
      role: 'button',
      name: 'Keep individual observations Summary',
      value: 'Keep individual observations',
    },
  ],
  'data.renameColumn': [
    { role: 'button', name: 'Rate (%) column, Number. Open column menu', value: 'Rate (%)' },
  ],
  'data.setColumnHidden': [
    { role: 'absent', name: 'Internal note column, Text. Open column menu', value: '' },
  ],
  'recipe.setFilter': [{ role: 'text', name: 'Filtered: Rate ≥ 10', value: 'Filtered: Rate ≥ 10' }],
  'recipe.clearFilter': [
    {
      role: 'text',
      name: 'Nothing has been changed. Stacking, filtering, sorting or deriving adds a step here that you can remove. The source rows are never changed.',
      value: '',
    },
  ],
  'recipe.stack': [{ role: 'text', name: 'Stacked 2 columns into Series / Value', value: '' }],
  'recipe.setSort': [{ role: 'text', name: 'Sorted: Rate, largest first', value: '' }],
  'recipe.removeStep': [
    {
      role: 'text',
      name: 'Nothing has been changed. Stacking, filtering, sorting or deriving adds a step here that you can remove. The source rows are never changed.',
      value: '',
    },
  ],
  'recipe.moveStep': [{ role: 'text', name: 'Filtered: Region = North', value: '' }],
  'recipe.derive': [{ role: 'text', name: 'Derived: Ratio = Rate ÷ 100', value: '' }],
};

/** The table destination control cases. */
export const tableChecks: Partial<Record<OperationName, Check[]>> = {
  'table.showColumn': [{ role: 'checkbox', name: 'Show Rate', value: true }],
  'tableColumn.hide': [{ role: 'checkbox', name: 'Show Rate', value: false }],
  'tableColumn.move': [],
  'tableColumn.moveEarlier': [],
  'table.setSearch': [{ role: 'checkbox', name: 'Let readers search', value: true }],
  'table.setRowsPerPage': [{ role: 'button', name: '25 Rows per page', value: '25' }],
  'table.setPhoneLayout': [
    {
      role: 'button',
      name: 'Priority columns + details Phone layout',
      value: 'Priority columns + details',
    },
  ],
  'table.setSort': [
    { role: 'button', name: 'Rate Default sort', value: 'Rate' },
    { role: 'radio', name: 'Descending', value: true },
  ],
  'table.setStickyFirstColumn': [{ role: 'checkbox', name: 'Sticky first column', value: true }],
  'table.setTotalRow': [{ role: 'checkbox', name: 'Totals row', value: true }],
  'tableColumn.setHeading': [{ role: 'textbox', name: 'Column heading', value: 'Rate (%)' }],
  'tableColumn.setPriority': [
    {
      role: 'button',
      name: 'Essential · always visible Mobile priority',
      value: 'Essential · always visible',
    },
  ],
  'tableColumn.setSortable': [{ role: 'checkbox', name: 'Allow sorting', value: true }],
  'tableColumn.setFormat': [
    { role: 'button', name: 'Custom · ,.1f Number format', value: 'Custom · ,.1f' },
  ],
  'tableColumn.setCellVisualization': [{ role: 'button', name: 'Bar Show as', value: 'Bar' }],
  'tableColumn.setAlign': [
    {
      role: 'radio',
      name: 'Right',
      scope: { role: 'radiogroup', name: /^Alignment(?: |$)/ },
      value: true,
    },
  ],
  'tableColumn.setWidth': [{ role: 'textbox', name: 'Width', value: '160' }],
};

/** The Refine destination control cases. */
export { refineChecks } from './fixtures/hand-editable-refine-checks';

/** The other destination control cases. */
export const otherChecks: Partial<Record<OperationName, Check[]>> = {
  'sequence.set': [{ role: 'button', name: 'Edit steps', value: 'Edit steps' }],
  'sequence.edit': [{ role: 'button', name: 'Edit steps', value: 'Edit steps' }],
  'sequence.remove': [{ role: 'button', name: 'Create sequence', value: 'Create sequence' }],
  'chartType.choose': [
    { role: 'row', name: 'Bar', scope: { role: 'grid', name: /^Bars(?: |$)/ }, value: true },
  ],
  'chartType.applyFirstSuggestion': [
    { role: 'row', name: 'Bar', scope: { role: 'grid', name: /^Bars(?: |$)/ }, value: true },
  ],
  'columns.set': [{ role: 'button', name: 'Rate, Total Values', value: 'Rate, Total' }],
  'columns.setSmallMultiples': [{ role: 'switch', name: 'Small multiples', value: true }],
  'axis.setField': [{ role: 'button', name: 'Year Labels', value: 'Year' }],
  'mark.setSmallMultiples': [
    { role: 'button', name: 'Region Panels by', value: 'Region' },
    { role: 'button', name: 'company Group by', value: 'company' },
  ],
  'annotation.add': [{ role: 'textbox', name: 'Text', value: 'Peak' }],
  'annotation.update': [
    { role: 'textbox', name: 'Text', value: 'Peak' },
    { role: 'textbox', name: 'Anchor Year', value: '2024' },
    { role: 'checkbox', name: 'Draw a connector to the anchor', value: false },
  ],
  'annotation.remove': [{ role: 'text', name: 'No notes yet.', value: '' }],
  'tooltip.set': [
    { role: 'textbox', name: 'Rate label in the tooltip', value: 'Rate (%)' },
    { role: 'textbox', name: 'Rate format in the tooltip', value: '.1f' },
  ],
  'document.rename': [
    { role: 'button', name: 'Annual revenue, document menu', value: 'Annual revenue' },
  ],
  'text.set': [{ role: 'textbox', name: 'Title', value: 'Annual revenue' }],
  'text.setAltText': [{ role: 'textbox', name: 'Alt text', value: 'Revenue rose each year.' }],
  'text.setSourceLink': [
    { role: 'textbox', name: 'Source link', value: 'https://example.org/data' },
  ],
  'layout.setMotion': [
    {
      role: 'button',
      name: 'Fluid · continuous, bounded Motion',
      value: 'Fluid · continuous, bounded',
    },
  ],
  'layout.setWatermark': [{ role: 'switch', name: 'Include OpenChart attribution', value: true }],
  'layout.setLogo': [{ role: 'switch', name: 'Logo', value: false }],
  'layout.setHeight': [{ role: 'textbox', name: 'Chart height in pixels', value: '600' }],
  'theme.setDarkMode': [
    {
      role: 'radio',
      name: 'Reader’s device',
      scope: { role: 'radiogroup', name: /^Dark mode(?: |$)/ },
      value: true,
    },
  ],
  'theme.setLocale': [
    { role: 'button', name: 'German (Germany) Output locale', value: 'German (Germany)' },
  ],
  'axis.setIntervalEndpoint': [{ role: 'button', name: 'Upper End', value: 'Upper' }],
  'colors.setField': [{ role: 'button', name: 'Region Group by', value: 'Region' }],
};
