/** Annotation and tooltip settings survive edits and chart switches. */
import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { expectEdit, run } from '../../test/fixtures/operation-assertions';
import { rates, ratesTable } from '../../test/fixtures/phase-3-projects';
import { carryOver } from '../chart-types/carry-over';
import { newProject, updateSpec } from '../project';
import { chartOf } from '../spec-kind';

const peak: Annotation = { id: 'peak', type: 'text', x: '2024-01-01', y: 0.3, text: 'Peak' };

function edit(note: Annotation, changes: unknown, expected: Annotation, label: string) {
  const spec: ChartSpec = {
    ...rates,
    annotations: [{ id: 'other', type: 'refline', y: 0.2 }, note],
  };
  const project = newProject(spec);
  expectEdit(
    project,
    { name: 'annotation.update', input: { ref: 'annotation:peak', changes } },
    updateSpec(project, { ...spec, annotations: [spec.annotations?.[0] ?? peak, expected] }),
    label,
  );
}

function refuse(note: Annotation, changes: unknown, message: string, reason = 'input') {
  const project = newProject({ ...rates, annotations: [note] });
  const before = structuredClone(project);
  expect(run(project, 'annotation.update', { ref: 'annotation:peak', changes })).toEqual({
    ok: false,
    reason,
    message,
  });
  expect(project).toEqual(before);
}

describe('note edits', () => {
  it('hides a note on phones', () =>
    edit(
      peak,
      { phone: 'hide' },
      { ...peak, responsive: 'hide' },
      'Hide the note “Peak” on phones',
    ));
  it('writes empty text without deleting it and names the note before the edit', () =>
    edit(peak, { text: '' }, { ...peak, text: '' }, 'Edit the note “Peak”'));
  it('moves both anchors with typed numeric parsing', () =>
    edit(
      peak,
      { x: '2023-01-01', y: '0.4' },
      { ...peak, x: '2023-01-01', y: 0.4 },
      'Move the note “Peak”',
    ));
  it('edits label and temporal range anchors', () => {
    const note: Annotation = {
      id: 'peak',
      type: 'range',
      x1: '2023-01-01',
      x2: '2024-01-01',
      label: 'Period',
    };
    edit(
      note,
      { label: '', x1: '2023-06-01' },
      { ...note, label: '', x1: '2023-06-01' },
      'Edit the note “Period”',
    );
  });
  it('moves a numeric range on its own axis', () => {
    const note: Annotation = { id: 'peak', type: 'range', y1: 0.2, y2: 0.3 };
    edit(note, { y1: '0.1', y2: '0.4' }, { ...note, y1: 0.1, y2: 0.4 }, 'Move the note');
  });
  it('moves vertical and horizontal lines', () => {
    edit(
      { id: 'peak', type: 'refline', x: '2023-01-01' },
      { x: '2024-01-01' },
      { id: 'peak', type: 'refline', x: '2024-01-01' },
      'Move the note',
    );
    edit(
      { id: 'peak', type: 'refline', y: 0.2 },
      { y: '0.4' },
      { id: 'peak', type: 'refline', y: 0.4 },
      'Move the note',
    );
  });
  it.each([undefined, true, false] as const)(
    'connector true restores the default from %s',
    (connector) => {
      edit(
        { ...peak, ...(connector !== undefined ? { connector } : {}) },
        { connector: true },
        peak,
        'Draw a connector for the note “Peak”',
      );
    },
  );
  it.each(['curve', 'straight', 'drop-line', { type: 'curve' as const }] as const)(
    'connector true keeps authored %j',
    (connector) => {
      const note = { ...peak, connector };
      edit(note, { connector: true }, note, 'Draw a connector for the note “Peak”');
    },
  );
  it('writes connector false explicitly', () =>
    edit(
      peak,
      { connector: false },
      { ...peak, connector: false },
      'Remove the connector from the note “Peak”',
    ));
  it('shows a note on phones', () =>
    edit(
      peak,
      { phone: 'show' },
      { ...peak, responsive: false },
      'Show the note “Peak” on phones',
    ));
  it('lets the engine move a note below on phones', () =>
    edit(
      { ...peak, responsive: false },
      { phone: 'notes' },
      peak,
      'Let the note “Peak” move below the chart on phones',
    ));
  it('names mixed changes as an edit', () =>
    edit(
      peak,
      { y: '0.4', connector: false },
      { ...peak, y: 0.4, connector: false },
      'Edit the note “Peak”',
    ));
  it('colors a range band and sets its opacity, normalizing a short hex', () => {
    const band: Annotation = { id: 'peak', type: 'range', x1: '2023-01-01', x2: '2024-01-01' };
    edit(
      band,
      { color: '#3D6' },
      { ...band, fill: '#33dd66' },
      'Set the color of the note to #33dd66',
    );
    edit(band, { opacity: 0.15 }, { ...band, opacity: 0.15 }, 'Set the opacity of the note to 15%');
  });
  it('colors a line by its rule and a text note by its text', () => {
    const line: Annotation = { id: 'peak', type: 'refline', y: 0.2 };
    edit(
      line,
      { color: '#3d6fe0' },
      { ...line, stroke: '#3d6fe0' },
      'Set the color of the note to #3d6fe0',
    );
    edit(
      peak,
      { color: '#3d6fe0' },
      { ...peak, fill: '#3d6fe0' },
      'Set the color of the note “Peak” to #3d6fe0',
    );
  });
  it('returns a band to the theme color when the color is empty', () => {
    const band: Annotation = {
      id: 'peak',
      type: 'range',
      x1: '2023-01-01',
      x2: '2024-01-01',
      fill: '#3d6fe0',
      opacity: 0.2,
    };
    const { fill: _fill, ...themed } = band;
    edit(band, { color: '' }, themed, 'Use the theme color for the note');
    const line: Annotation = { id: 'peak', type: 'refline', y: 0.2, stroke: '#3d6fe0' };
    edit(
      line,
      { color: '' },
      { id: 'peak', type: 'refline', y: 0.2 },
      'Use the theme color for the note',
    );
  });
  it('names a color and opacity change together as an edit', () => {
    const band: Annotation = { id: 'peak', type: 'range', x1: '2023-01-01', x2: '2024-01-01' };
    edit(
      band,
      { color: '#3d6fe0', opacity: 0.12 },
      { ...band, fill: '#3d6fe0', opacity: 0.12 },
      'Edit the note',
    );
  });
});

describe('note refusals', () => {
  it('refuses a color that is not hex and an opacity outside 0 to 1', () => {
    refuse(
      peak,
      { color: 'blue' },
      '“changes.color” must be a hex color (# and three or six hex digits) or empty for the theme’s color, not “blue”.',
    );
    const band: Annotation = { id: 'peak', type: 'range', x1: '2023-01-01', x2: '2024-01-01' };
    refuse(band, { opacity: 1.5 }, '“changes.opacity” must be from 0 to 1, not 1.5.');
  });
  it('refuses opacity on text notes and lines, which OpenChart draws opaque', () => {
    refuse(peak, { opacity: 0.5 }, '“changes.opacity” applies to ranges.');
    refuse(
      { id: 'peak', type: 'refline', y: 0.2 },
      { opacity: 0.5 },
      '“changes.opacity” applies to ranges.',
    );
  });
  it('rejects an unsupported phone choice while naming the three choices', () => {
    refuse(
      peak,
      { phone: 'off' },
      '“changes.phone” must be one of show, notes, hide; received "off".',
    );
  });
  it.each([
    ['label', 'X', '“changes.label” applies to ranges and lines.'],
    ['x1', '1', '“changes.x1” applies to ranges.'],
    ['x2', '1', '“changes.x2” applies to ranges.'],
    ['y1', '1', '“changes.y1” applies to ranges.'],
    ['y2', '1', '“changes.y2” applies to ranges.'],
  ])('refuses %s on a text note', (field, value, message) =>
    refuse(peak, { [field]: value }, message),
  );
  it.each([
    ['text', 'X', '“changes.text” applies to text notes.'],
    ['x', '2024-01-01', '“changes.x” applies to text notes and vertical lines.'],
    ['y', '0.3', '“changes.y” applies to text notes and horizontal lines.'],
    ['connector', false, '“changes.connector” applies to text notes.'],
  ])('refuses %s on a range', (field, value, message) =>
    refuse({ id: 'peak', type: 'range', y1: 0.1, y2: 0.2 }, { [field]: value }, message),
  );
  it('refuses x on a horizontal line and y on a vertical line', () => {
    refuse(
      { id: 'peak', type: 'refline', y: 0.3 },
      { x: '2024-01-01' },
      '“changes.x” applies to text notes and vertical lines.',
    );
    refuse(
      { id: 'peak', type: 'refline', x: '2024-01-01' },
      { y: '0.3' },
      '“changes.y” applies to text notes and horizontal lines.',
    );
  });
  it('refuses invalid quantitative anchors without changing the project', () =>
    refuse(peak, { y: 'lots' }, 'Use a numeric anchor on a numeric axis.', 'refused'));
  it('refuses blank anchors', () => refuse(peak, { x: '' }, 'Enter an anchor value.', 'refused'));
  it('rejects empty changes at parse time', () =>
    refuse(peak, {}, '“changes” must name at least one field to change.'));
  it.each([[[], 'There is no note with id “peak” in this chart.']] as const)(
    'refuses missing or duplicate identity %j',
    (annotations, message) => {
      const project = updateSpec(newProject(rates), { ...rates, annotations: [...annotations] });
      expect(chartOf(project.spec)?.annotations).toEqual([...annotations]);
      expect(
        run(project, 'annotation.update', {
          ref: 'annotation:peak',
          changes: { text: 'X' },
        }),
      ).toEqual({ ok: false, reason: 'refused', message });
    },
  );
  it('repairs duplicate ids before editing only the referenced note', () => {
    const project = updateSpec(newProject(rates), { ...rates, annotations: [peak, peak] });
    const annotations = [
      { ...peak, id: 'annotation-1' },
      { ...peak, id: 'annotation-2' },
    ];
    expect(chartOf(project.spec)?.annotations).toEqual(annotations);
    expectEdit(
      project,
      {
        name: 'annotation.update',
        input: { ref: 'annotation:annotation-1', changes: { text: 'X' } },
      },
      updateSpec(project, {
        ...rates,
        annotations: [{ ...annotations[0], text: 'X' }, annotations[1]],
      }),
      'Edit the note “Peak”',
    );
    expect(
      run(project, 'annotation.update', { ref: 'annotation:peak', changes: { text: 'X' } }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message: 'There is no note with id “peak” in this chart.',
    });
  });
  it('requires a chart', () =>
    expect(
      run(newProject(ratesTable), 'annotation.update', {
        ref: 'annotation:peak',
        changes: { text: 'X' },
      }),
    ).toEqual({ ok: false, reason: 'refused', message: 'This edit requires a chart.' }));
});

it.each([
  ['revenue', 'lots', 'number', ',.1f'],
  ['revenue', '%b %Y', 'number', ',.1f'],
  ['year', ',.1f', 'date', '%b %Y'],
  ['year', 'March', 'date', '%b %Y'],
])('rejects %s tooltip format %s without changing the project', (field, format, kind, example) => {
  const project = newProject(revenueSpec);
  const before = structuredClone(project);
  expect(run(project, 'tooltip.set', { fields: [{ field, format }] })).toEqual({
    ok: false,
    reason: 'input',
    message: `“${format}” is not a ${kind} format, such as ${example}.`,
  });
  expect(project).toEqual(before);
});

it('sets number and date formats and trims tooltip titles', () => {
  const project = newProject(revenueSpec);
  const expected = structuredClone(revenueSpec);
  expected.encoding.tooltip = [
    { field: 'revenue', type: 'quantitative', title: 'Sales', format: ',.1f' },
    { field: 'year', type: 'temporal', title: 'Year', format: '%b %Y' },
  ];
  expectEdit(
    project,
    {
      name: 'tooltip.set',
      input: {
        fields: [
          { field: 'revenue', title: '  Sales  ', format: ',.1f' },
          { field: 'year', title: ' Year ', format: '%b %Y' },
        ],
      },
    },
    updateSpec(project, expected),
    'Show revenue and year in tooltips',
  );
});

it('drops a tooltip title containing only whitespace', () => {
  const project = newProject(revenueSpec);
  const expected = structuredClone(revenueSpec);
  expected.encoding.tooltip = [{ field: 'revenue', type: 'quantitative' }];
  expectEdit(
    project,
    { name: 'tooltip.set', input: { fields: [{ field: 'revenue', title: ' \n ' }] } },
    updateSpec(project, expected),
    'Show revenue in tooltips',
  );
});

it('omits description and tooltip keys when the previous chart has neither', () => {
  const previous = structuredClone(revenueSpec);
  delete previous.description;
  delete previous.encoding.tooltip;
  const destination = structuredClone(previous);
  destination.description = 'Destination default';
  destination.encoding.tooltip = { field: 'year', type: 'temporal' };
  const expected = { ...previous, a11y: previous.a11y, annotations: previous.annotations };
  expect(carryOver(previous, destination)).toStrictEqual(expected);
});

it('changes the range pattern without replacing its other styling', () => {
  const band: Annotation = {
    id: 'peak',
    type: 'range',
    y1: 0.2,
    y2: 0.3,
    fill: '#112233',
    opacity: 0.2,
  };
  edit(
    band,
    { fillPattern: 'hatch' },
    { ...band, fillPattern: 'hatch' },
    'Add stripes to the note',
  );
  edit(
    { ...band, fillPattern: 'hatch' },
    { fillPattern: 'none' },
    { ...band, fillPattern: 'none' },
    'Remove stripes from the note',
  );
});
it('refuses invalid patterns and unsupported note display choices', () => {
  refuse(peak, { fillPattern: 2 }, '“changes.fillPattern” must be one of none, hatch; received 2.');
  refuse(peak, { fillPattern: 'hatch' }, '“changes.fillPattern” applies to ranges.');
  refuse(
    { id: 'peak', type: 'refline', y: 0.2 },
    { phone: 'notes' },
    'Only text notes can move to the numbered list.',
  );
});
