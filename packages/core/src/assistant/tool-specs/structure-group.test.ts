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
  'tooltip.set',
] as const;

describe('structure tool specs', () => {
  it('exposes the exact allowlist of 46 structure operations', () => {
    expect(Object.keys(STRUCTURE_GROUP).sort()).toEqual([...EXPECTED_STRUCTURE_OPERATIONS]);
  });

  it('describes calendar periods for summaries', () => {
    expect(STRUCTURE_GROUP['data.setSummary']?.input.properties?.period).toEqual({
      type: 'object',
      additionalProperties: false,
      description: 'Group a date field in groupby by its UTC calendar period.',
      properties: {
        field: { type: 'string' },
        unit: { type: 'string', enum: ['year', 'quarter', 'month', 'week', 'day'] },
      },
      required: ['field', 'unit'],
    });
  });

  describeToolAgreement('structure group agreement', STRUCTURE_GROUP);
});
