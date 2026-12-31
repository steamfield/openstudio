/** Each phone display choice is one undoable note operation. */

import { chartOf } from '@openstudio/core/spec-kind';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { describe, expect, test } from 'vitest';
import { annotationRow } from '../../../test/annotate-step';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { emulateReducedMotion } from '../../../test/reduced-motion';
import { expectUndo, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { preview } from '../../../test/visualize-step';

const hash = '#/visualize/annotate';

test('Enter on an unchanged date anchor preserves its authored time without history', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: annotatedProject([
      { id: 'peak', type: 'text', x: '2022-01-01T12:00:00Z', y: 300, text: 'Peak' },
    ]),
  });
  await annotationRow(studio, 'Peak').click();
  const before = await readChartDocument(studio);
  const anchor = studio.getByRole('textbox', { name: 'Anchor year', exact: true });
  await expect.element(anchor).toHaveValue('2022-01-01');
  await anchor.click();
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Nothing to undo');
  expect(await readChartDocument(studio)).toEqual(before);
});

test('phone choices explain their effects and Hide undoes as one step', async () => {
  const project = annotatedProject();
  const studio = await renderStudio({ hash: '#/visualize/annotate', project });
  await annotationRow(studio, 'Peak').click();
  const select = studio.getByRole('button', { name: /On phones/ });
  await expect.element(select).toBeVisible();
  await select.click();
  expect(
    studio
      .getByRole('listbox')
      .getByRole('option')
      .elements()
      .map((element) => element.textContent),
  ).toEqual(['Keep on the chart', 'Move to the numbered list', 'Hide on phones']);
  await studio.getByRole('option', { name: 'Hide on phones', exact: true }).click();
  await expectUndo(studio, 'Hide the note “Peak” on phones');
  await expect
    .element(
      studio.getByText('Phones and other narrow screens leave this note out.', { exact: true }),
    )
    .toBeVisible();
  expect((await readChartDocument(studio)).annotations).toEqual([
    { id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Peak', responsive: 'hide' },
    { id: 'later', type: 'text', x: '2023-01-01', y: 450, text: 'Later' },
  ]);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(
      studio.getByText(
        'A narrow chart can move the note to the numbered list below; below 400px one note stays on the chart.',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect((await readChartDocument(studio)).annotations).toEqual(chartOf(project.spec)?.annotations);
  await expect.element(select).toBeVisible();
  await select.click();
  await studio.getByRole('option', { name: 'Keep on the chart', exact: true }).click();
  await expect
    .element(studio.getByText('The note stays on the chart at every width.', { exact: true }))
    .toBeVisible();
});

test.each([
  { typed: 'and entered', keys: '{Enter}', drawnAt: '400' },
  { typed: 'without Enter', keys: '', drawnAt: '300' },
])(
  'dragging an anchor after its position was typed $typed keeps the dragged position',
  async ({ keys, drawnAt }) => {
    await emulateReducedMotion();
    const studio = await renderStudio({ hash, project: annotatedProject() });
    await annotationRow(studio, 'Peak').click();
    const anchor = studio.getByRole('textbox', { name: 'Anchor revenue', exact: true });
    await anchor.fill('400');
    if (keys) {
      await studio.userEvent.keyboard(keys);
      await expectUndo(studio, 'Move the note “Peak”');
    }
    await expect.element(anchor).toHaveFocus();
    const chart = preview(studio);
    const area = chart.element().getBoundingClientRect();
    const label = async (text: string) => {
      const box = (
        await chart.getByText(text, { exact: true }).first().findElement()
      ).getBoundingClientRect();
      // A value's label sits just above its gridline.
      return { x: box.left + box.width / 2 - area.left, y: box.bottom + 3 - area.top };
    };
    const [{ x }, from, to] = [await label('2022'), await label(drawnAt), await label('200')];
    await studio.userEvent.dragAndDrop(chart, chart, {
      sourcePosition: { x, y: from.y },
      targetPosition: { x, y: to.y },
    });
    const dragged = async () => {
      const note = (await readChartDocument(studio)).annotations?.[0];
      return note?.type === 'text' ? note.y : undefined;
    };
    const y = await dragged();
    expect(y).toBeGreaterThan(150);
    expect(y).toBeLessThan(250);
    await expect
      .poll(() => Number((anchor.element() as HTMLInputElement).value))
      .toBeCloseTo(Number(y), 1);
    await studio.getByRole('tab', { name: 'Refine' }).click();
    expect(await dragged()).toBe(y);
  },
);

test('picking another note in the list saves the position being typed', async () => {
  const studio = await renderStudio({ hash, project: annotatedProject() });
  await annotationRow(studio, 'Peak').click();
  const anchor = studio.getByRole('textbox', { name: 'Anchor revenue', exact: true });
  await anchor.fill('400');
  await annotationRow(studio, 'Later').click();
  await expect.element(anchor).toHaveValue('450');
  await expectUndo(studio, 'Move the note “Peak”');
  await annotationRow(studio, 'Peak').click();
  await expect.element(anchor).toHaveValue('400');
  expect((await readChartDocument(studio)).annotations).toEqual([
    { id: 'peak', type: 'text', x: '2022-01-01', y: 400, text: 'Peak' },
    { id: 'later', type: 'text', x: '2023-01-01', y: 450, text: 'Later' },
  ]);
});

test('leaving a note with a refused position says the position was not kept', async () => {
  const studio = await renderStudio({ hash, project: annotatedProject() });
  await annotationRow(studio, 'Peak').click();
  const anchor = studio.getByRole('textbox', { name: 'Anchor revenue', exact: true });
  await anchor.fill('lots');
  await annotationRow(studio, 'Later').click();
  await expect.element(anchor).toHaveValue('450');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(notice)
    .toHaveTextContent('Use a numeric anchor on a numeric axis.“Peak” kept its saved settings.');
  await annotationRow(studio, 'Peak').click();
  await expect.element(anchor).toHaveValue('300');
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('Undo after a refused position clears the refusal, and Redo does not bring it back', async () => {
  const studio = await renderStudio({ hash, project: annotatedProject() });
  await annotationRow(studio, 'Peak').click();
  const anchor = studio.getByRole('textbox', { name: 'Anchor revenue', exact: true });
  await anchor.fill('400');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Move the note “Peak”');
  await anchor.fill('lots');
  await studio.userEvent.keyboard('{Enter}');
  const refusal = studio.getByText('Use a numeric anchor on a numeric axis.', { exact: true });
  await expect.element(refusal).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(anchor).toHaveValue('300');
  await expect.element(refusal).not.toBeInTheDocument();
  await expect.element(anchor).toBeValid();
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.element(anchor).toHaveValue('400');
  await expect.element(refusal).not.toBeInTheDocument();
  await expect.element(anchor).toBeValid();
});

/** Refused anchors and chart-specific placement help. */
describe('refused anchors and chart-specific placement help', () => {
  test('restoring the saved numeric anchor clears its refusal on Enter', async () => {
    const project = annotatedProject();
    const studio = await renderStudio({ hash, project });
    await annotationRow(studio, 'Peak').click();
    const anchor = studio.getByRole('textbox', { name: 'Anchor revenue', exact: true });
    await expect.element(anchor).toHaveValue('300');
    const before = await readChartDocument(studio);
    await anchor.fill('lots');
    await studio.userEvent.keyboard('{Enter}');
    const alert = studio.getByRole('alert');
    await expect.element(alert).toHaveTextContent('Use a numeric anchor on a numeric axis.');
    await anchor.fill('300');
    await studio.userEvent.keyboard('{Enter}');
    await expect.element(alert).not.toBeInTheDocument();
    await expect.element(anchor).toHaveValue('300');
    expect(await readChartDocument(studio)).toEqual(before);
    await expectUndo(studio, 'Nothing to undo');
  });

  test.each([
    ['pie', 'A pie'],
    ['election-donut', 'An election donut'],
  ] as const)('%s names itself in canvas and typed placement help', async (type, name) => {
    const studio = await renderStudio({ hash, project: chartProject(type, { refine: 0 }) });
    const tools = studio.getByRole('group', { name: 'Add a note', exact: true });
    for (const tool of ['Text', 'Range', 'Line'])
      await expect.element(tools.getByRole('button', { name: tool, exact: true })).toBeDisabled();
    await expect
      .element(studio.getByRole('button', { name: 'Add with values' }))
      .not.toBeInTheDocument();
    await expect
      .element(
        studio.getByText(`${name} has no axes for notes. Use Description instead.`, {
          exact: true,
        }),
      )
      .toBeVisible();
  });
});

test('a range can use diagonal stripes and stays inline by default', async () => {
  const range = { id: 'band', type: 'range', y1: 100, y2: 300, label: 'Band' } as const;
  const studio = await renderStudio({ hash, project: annotatedProject([range]) });
  await annotationRow(studio, 'Band').click();
  const settings = studio.getByRole('group', { name: 'Selected note' });
  await settings.getByText('Use diagonal stripes', { exact: true }).click();
  await expect
    .element(settings.getByRole('checkbox', { name: 'Use diagonal stripes' }))
    .toBeChecked();
  await expectUndo(studio, 'Add stripes to the note “Band”');
  expect((await readChartDocument(studio)).annotations).toEqual([
    { ...range, fillPattern: 'hatch' },
  ]);
  await settings.getByRole('button', { name: /On phones/ }).click();
  await expect.element(studio.getByRole('listbox')).toBeVisible();
  expect(
    studio
      .getByRole('option')
      .elements()
      .map((option) => option.textContent),
  ).toEqual(['Keep on the chart', 'Hide on phones']);
  await studio.userEvent.keyboard('{Escape}');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect((await readChartDocument(studio)).annotations).toEqual([range]);
});

test('a short numeric anchor keeps its full precision until the author edits it', async () => {
  const studio = await renderStudio({
    hash,
    project: annotatedProject([
      { id: 'peak', type: 'text', x: '2022-01-01', y: 374.2671009771986, text: 'Peak' },
    ]),
  });
  await annotationRow(studio, 'Peak').click();
  const before = await readChartDocument(studio);
  const field = studio.getByRole('textbox', { name: 'Anchor revenue' });
  await expect.element(field).toHaveValue('374.27');
  await field.click();
  await studio.userEvent.keyboard('{Enter}{Tab}');
  await expectUndo(studio, 'Nothing to undo');
  expect(await readChartDocument(studio)).toEqual(before);
  await field.fill('374.123456');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Move the note “Peak”');
  expect((await readChartDocument(studio)).annotations).toEqual([
    { id: 'peak', type: 'text', x: '2022-01-01', y: 374.123456, text: 'Peak' },
  ]);
});

test('Anchored at distinguishes close positions on a narrow numeric axis', async () => {
  const project = annotatedProject([
    { id: 'peak', type: 'text', x: '2022-01-01', y: 300.001234567, text: 'Peak' },
  ]);
  const channel = chartOf(project.spec)!.encoding.y!;
  channel.scale = { domainMin: 300, domainMax: 300.005 };
  channel.axis = { tickStep: 0.001 };
  const studio = await renderStudio({ hash, project });
  await annotationRow(studio, 'Peak').click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Anchor revenue' }))
    .toHaveValue('300.00123');
  await expectUndo(studio, 'Nothing to undo');
});
