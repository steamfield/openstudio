import { describe, expect, it } from 'vitest';
import { describeToolAgreement } from '../../../test/tool-agreement';
import { STRUCTURE_GROUP } from './index';

const EXPECTED_STRUCTURE_OPERATIONS = [
  'annotation.add',
  'annotation.remove',
  'annotation.update',
  'chartType.applyFirstSuggestion',
  'chartType.choose',
  'columns.set',
  'columns.setSmallMultiples',
  'data.clearFilter',
  'data.clearSummary',
  'data.renameColumn',
  'data.setColumnHidden',
  'data.setColumnType',
  'data.setFilter',
  'data.setSummary',
  'document.rename',
  'layout.setHeight',
  'layout.setLogo',
  'layout.setMotion',
  'layout.setWatermark',
  'recipe.clearFilter',
  'recipe.derive',
  'recipe.moveStep',
  'recipe.removeStep',
  'recipe.setFilter',
  'recipe.setSort',
  'recipe.stack',
  'table.setPhoneLayout',
  'table.setRowsPerPage',
  'table.setSearch',
  'table.setSort',
  'table.setStickyFirstColumn',
  'table.setTotalRow',
  'table.showColumn',
  'tableColumn.hide',
  'tableColumn.move',
  'tableColumn.moveEarlier',
  'tableColumn.setAlign',
  'tableColumn.setCellVisualization',
  'tableColumn.setFormat',
  'tableColumn.setHeading',
  'tableColumn.setPriority',
  'tableColumn.setSortable',
  'tableColumn.setWidth',
  'text.set',
  'text.setAltText',
  'text.setSourceLink',
  'theme.setDarkMode',
  'theme.setLocale',
  'tooltip.set',
] as const;

describe('structure tool specs', () => {
  it('exposes the exact allowlist of 49 structure operations', () => {
    expect(Object.keys(STRUCTURE_GROUP).sort()).toEqual([...EXPECTED_STRUCTURE_OPERATIONS]);
  });

  describeToolAgreement('structure group agreement', STRUCTURE_GROUP);
});
