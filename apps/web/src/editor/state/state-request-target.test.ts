/** Checks request targeting independently of the open inspector and document history. */
import { newProject } from '@openstudio/core/project';
import { applyOk } from '@openstudio/core/test/fixtures/operation-assertions';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { describe, expect, it } from 'vitest';
import { editorState, titled } from '../../test/fixtures/editor-state-fixtures';
import { editorReducer } from './state';

describe('the request target', () => {
  it('keeps a bar whose own color changed and drops it when Undo removes that color', () => {
    const bars = refineProject('bar');
    const part = { kind: 'series', name: 'Acme' } as const;
    const recolored = applyOk(bars, 'colors.setSeriesColor', {
      ref: part,
      color: '#ff8800',
      preserveOthers: true,
    }).project;
    const applied = editorReducer(editorState(bars), {
      type: 'operationApplied',
      project: recolored,
      label: 'Set the Acme bar color to #ff8800',
    });
    const selected = editorReducer(applied, { type: 'partSelected', part });
    const retitled = editorReducer(selected, {
      type: 'operationApplied',
      project: applyOk(recolored, 'text.set', { key: 'title', text: 'Income' }).project,
      label: 'Set the title to “Income”',
    });
    const back = editorReducer(retitled, { type: 'undone' });
    const removed = editorReducer(back, { type: 'undone' });
    expect(
      [retitled, back, removed].map(({ selectedPart, requestTarget }) => [
        selectedPart,
        requestTarget,
      ]),
    ).toEqual([
      [part, part],
      [part, part],
      [null, { kind: 'missing', ref: part }],
    ]);
  });

  const table = newProject(
    tableSpec([{ Year: '2024', Rate: 10 }], { chrome: { title: 'Income' } }),
  );
  const column = { kind: 'column', field: 'Year' } as const;
  const selection = { field: 'Year', index: 0 };
  const choose = { type: 'tableColumnSelected', selection } as const;
  const selected = editorReducer(editorState(table), choose);
  const title = { kind: 'chrome', key: 'title' } as const;

  it('keeps both inspectors while only the last explicit selection targets chat', () => {
    const part = editorReducer(selected, { type: 'partSelected', part: title });
    expect(part).toEqual({ ...selected, selectedPart: title, requestTarget: title });
    const again = editorReducer(part, choose);
    expect(again).toEqual({ ...part, requestTarget: column });
    expect(editorReducer(again, { type: 'partDeselected', part: title })).toEqual(selected);
  });

  it('rechecks a draft column across an outside replacement, undo and redo', () => {
    const replacement = newProject(tableSpec([{ Date: '2024', Rate: 10 }]));
    const changed = editorReducer(selected, {
      type: 'outsideChartChanged',
      base: table,
      project: replacement,
    });
    const undone = editorReducer(changed, { type: 'undone' });
    const redone = editorReducer(undone, { type: 'redone' });
    // A vanished column still identifies the draft so Send can refuse it instead of guessing.
    expect(
      [changed, undone, redone].map(({ requestTarget, tableColumn }) => [
        requestTarget,
        tableColumn,
      ]),
    ).toEqual([
      [{ kind: 'missing', ref: column }, null],
      [column, null],
      [{ kind: 'missing', ref: column }, null],
    ]);
  });

  it('leaving and returning to a table never revives a removed request target', () => {
    const removed = editorReducer(selected, { type: 'requestTargetRemoved' });
    const chart = editorReducer(removed, {
      type: 'operationApplied',
      project: titled('Income'),
      label: 'Change chart type to Lines',
    });
    const restored = editorReducer(chart, { type: 'undone' });
    expect(
      [removed, chart, restored].map(({ requestTarget, tableColumn }) => [
        requestTarget,
        tableColumn,
      ]),
    ).toEqual([
      [null, selection],
      [null, selection],
      [null, selection],
    ]);
  });

  it('returning to size scope through navigation drops the global request target', () => {
    const chart = editorReducer(editorState(titled('Income')), {
      type: 'socialChanged',
      change: { enabled: true },
    });
    const global = editorReducer(chart, { type: 'socialChanged', change: { scope: 'global' } });
    const part = editorReducer(global, { type: 'partSelected', part: title });
    const publish = editorReducer(part, { type: 'routeChanged', route: { name: 'publish' } });
    expect([
      part.social.scope,
      part.requestTarget,
      publish.social.scope,
      publish.requestTarget,
    ]).toEqual(['global', title, 'size', null]);
  });

  it('changing social scope clears the part target with its selection', () => {
    const chart = editorReducer(editorState(titled('Income')), {
      type: 'socialChanged',
      change: { enabled: true },
    });
    const part = editorReducer(chart, { type: 'partSelected', part: title });
    expect(part.requestTarget).toEqual(title);
    expect(editorReducer(part, { type: 'socialChanged', change: { scope: 'global' } })).toEqual({
      ...editorReducer(chart, { type: 'socialChanged', change: { scope: 'global' } }),
      requestTarget: null,
    });
  });
});
