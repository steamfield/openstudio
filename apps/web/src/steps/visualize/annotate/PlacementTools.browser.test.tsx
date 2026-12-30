import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
/** Canvas tools arm, place one note, and disarm on Escape or navigation. */

import { chartProject } from '@openstudio/core/test/generate/charts';
import { expect, onTestFinished, test, vi } from 'vitest';
import { annotationRow } from '../../../test/annotate-step';
import { goToStep, goToTab } from '../../../test/data-step';
import { expectUndo, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { preview, type Studio } from '../../../test/visualize-step';

function tools(studio: Studio) {
  return studio.getByRole('group', { name: 'Add a note', exact: true });
}
async function plotClick(studio: Studio) {
  const chart = preview(studio);
  const bounds = (await chart.findElement()).getBoundingClientRect();
  await chart.click({ position: { x: bounds.width * 0.5, y: bounds.height * 0.5 } });
}
async function plotDrag(studio: Studio) {
  const chart = preview(studio);
  const bounds = (await chart.findElement()).getBoundingClientRect();
  await studio.userEvent.pointer([
    {
      target: chart,
      coords: { x: bounds.width * 0.35, y: bounds.height * 0.5 },
      keys: '[MouseLeft>]',
    },
    { target: chart, coords: { x: bounds.width * 0.65, y: bounds.height * 0.5 } },
    { keys: '[/MouseLeft]' },
  ]);
}
test('Range places exactly one selected range, disarms and undoes the same note', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await expect.element(tools(studio)).toBeVisible();
  const group = tools(studio);
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(['Text', 'Range', 'Line']);
  for (const name of ['Text', 'Range', 'Line'])
    await expect
      .element(group.getByRole('button', { name, exact: true }))
      .toHaveAttribute('aria-pressed', 'false');
  const range = group.getByRole('button', { name: 'Range', exact: true });
  await range.click();
  await expect.element(range).toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'Drag across the years' }))
    .toHaveTextContent(
      'Drag across the years on the chart to place the range. Esc turns Range off.',
    );
  await plotDrag(studio);
  await expect.element(preview(studio).getByRole('textbox')).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  const notes = (await readChartDocument(studio)).annotations;
  expect(notes).toEqual([
    {
      id: expect.any(String),
      type: 'range',
      x1: expect.any(String),
      x2: expect.any(String),
    },
  ]);
  await expect
    .element(studio.getByRole('grid', { name: 'Annotations', exact: true }).getByRole('row'))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(range).toHaveAttribute('aria-pressed', 'false');
  await expect
    .element(studio.getByText('Double-click the chart where the note goes.', { exact: true }))
    .toBeVisible();
  await expectUndo(studio, 'Add the range');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect((await readChartDocument(studio)).annotations ?? []).toEqual([]);
});
test('Escape and leaving Annotate disarm Range without adding a note', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await expect.element(tools(studio)).toBeVisible();
  const range = tools(studio).getByRole('button', { name: 'Range', exact: true });
  await range.click();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(range).toHaveAttribute('aria-pressed', 'false');
  await expect
    .element(studio.getByText('Double-click the chart where the note goes.', { exact: true }))
    .toBeVisible();
  expect((await readChartDocument(studio)).annotations ?? []).toEqual([]);
  await range.click();
  await goToTab(studio, 'Refine');
  await goToTab(studio, 'Annotate');
  await expect.element(range).toHaveAttribute('aria-pressed', 'false');
});
test('placing a line in the phone override leaves the base inspector alone', async () => {
  const base = { id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Peak' } as const;
  const project = newProject({
    ...structuredClone(revenueSpec),
    annotations: [base],
    overrides: { compact: { annotations: [] } },
  });
  const studio = await renderStudio({ hash: '#/visualize/annotate', project });
  await studio
    .getByRole('radiogroup', { name: 'Preview width' })
    .getByText('Phone', { exact: true })
    .click();
  await annotationRow(studio, 'Peak').click();
  const settings = studio.getByRole('group', { name: 'Selected note' });
  await expect.element(settings).toBeVisible();
  await tools(studio).getByRole('button', { name: 'Line', exact: true }).click();
  await plotClick(studio);
  await expect.element(preview(studio).getByRole('textbox')).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  const saved = await readChartDocument(studio);
  expect({ base: saved.annotations, overrides: saved.overrides }).toEqual({
    base: [base],
    overrides: {
      compact: {
        annotations: [{ id: expect.any(String), type: 'refline', x: expect.any(String) }],
      },
    },
  });
  await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'true');
  await expect
    .element(settings.getByRole('textbox', { name: 'Text', exact: true }))
    .toHaveValue('Peak');
});

test('Line click describes and adds one vertical refline', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await expect.element(tools(studio)).toBeVisible();
  await tools(studio).getByRole('button', { name: 'Line', exact: true }).click();
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'Esc turns Line off.' }))
    .toHaveTextContent('Click the chart where the vertical line goes. Esc turns Line off.');
  await plotClick(studio);
  await studio.userEvent.keyboard('{Enter}');
  expect((await readChartDocument(studio)).annotations).toEqual([
    { id: expect.any(String), type: 'refline', x: expect.any(String) },
  ]);
});
test('visiting Data disarms the hidden canvas before returning to Annotate', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await expect.element(tools(studio)).toBeVisible();
  await tools(studio).getByRole('button', { name: 'Range', exact: true }).click();
  await goToStep(studio, 'Data');
  await goToTab(studio, 'Annotate');
  for (const name of ['Text', 'Range', 'Line'])
    await expect
      .element(tools(studio).getByRole('button', { name, exact: true }))
      .toHaveAttribute('aria-pressed', 'false');
  await plotDrag(studio);
  expect((await readChartDocument(studio)).annotations ?? []).toEqual([]);
});

test('Text places one note and pressing the armed tool again adds nothing', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await expect.element(tools(studio)).toBeVisible();
  const text = tools(studio).getByRole('button', { name: 'Text', exact: true });
  await text.click();
  await plotClick(studio);
  const editor = preview(studio).getByRole('textbox');
  await editor.fill('Placed');
  await studio.userEvent.keyboard('{Enter}');
  const before = (await readChartDocument(studio)).annotations;
  expect(before).toEqual([
    {
      id: expect.any(String),
      type: 'text',
      x: expect.any(String),
      y: expect.any(Number),
      text: 'Placed',
    },
  ]);
  await text.click();
  await text.click();
  await expect.element(text).toHaveAttribute('aria-pressed', 'false');
  await plotClick(studio);
  expect((await readChartDocument(studio)).annotations).toEqual(before);
});
test('a non-temporal chart uses chart in its Range hint', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: chartProject('bar', { refine: 0 }),
  });
  await expect.element(tools(studio)).toBeVisible();
  await tools(studio).getByRole('button', { name: 'Range', exact: true }).click();
  await expect
    .element(
      studio.getByText('Drag across the chart to place the range. Esc turns Range off.', {
        exact: true,
      }),
    )
    .toBeVisible();
});
test('donuts disable note tools and explain how to add text', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: chartProject('donut', { refine: 0 }),
  });
  await expect.element(tools(studio)).toBeVisible();
  for (const name of ['Text', 'Range', 'Line'])
    await expect.element(tools(studio).getByRole('button', { name, exact: true })).toBeDisabled();
  await expect
    .element(
      studio.getByText('A donut has no axes for notes. Use Description instead.', { exact: true }),
    )
    .toBeVisible();
  await expect.element(studio.getByText('No notes yet.', { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Add with values', exact: true }))
    .not.toBeInTheDocument();
});
test('coarse pointers explain how to disarm without Escape', async () => {
  const original = window.matchMedia.bind(window);
  const match = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
    const media = original(query);
    if (query === '(pointer: coarse)') Object.defineProperty(media, 'matches', { value: true });
    return media;
  });
  onTestFinished(() => match.mockRestore());
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await expect.element(tools(studio)).toBeVisible();
  await tools(studio).getByRole('button', { name: 'Range', exact: true }).click();
  await expect
    .element(
      studio.getByText(
        'Drag across the years on the chart to place the range. Press Range again to turn it off.',
        { exact: true },
      ),
    )
    .toBeVisible();
});

test('Range and Line use the vertical numeric axis when categories occupy x', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: chartProject('column', {
      table: dataTable(
        [
          { company: 'Acme', revenue: 20 },
          { company: 'Beta', revenue: 30 },
          { company: 'Core', revenue: 40 },
        ],
        { roles: { labels: ['company'], values: ['revenue'] } },
      ),
      refine: 0,
    }),
  });
  const range = tools(studio).getByRole('button', { name: 'Range', exact: true });
  await range.click();
  const chart = preview(studio);
  const bounds = (await chart.findElement()).getBoundingClientRect();
  await studio.userEvent.pointer([
    {
      target: chart,
      coords: { x: bounds.width * 0.5, y: bounds.height * 0.4 },
      keys: '[MouseLeft>]',
    },
    { target: chart, coords: { x: bounds.width * 0.5, y: bounds.height * 0.65 } },
    { keys: '[/MouseLeft]' },
  ]);
  await chart.getByRole('textbox').click();
  await studio.userEvent.keyboard('{Enter}');
  const ranges = (await readChartDocument(studio)).annotations;
  expect(ranges).toEqual([
    { id: expect.any(String), type: 'range', y1: expect.any(Number), y2: expect.any(Number) },
  ]);
  await tools(studio).getByRole('button', { name: 'Line', exact: true }).click();
  await plotClick(studio);
  await chart.getByRole('textbox').click();
  await studio.userEvent.keyboard('{Enter}');
  expect((await readChartDocument(studio)).annotations).toEqual([
    ...(ranges ?? []),
    { id: expect.any(String), type: 'refline', y: expect.any(Number) },
  ]);
});

test('keyboard toggles can switch and clear tools with Space', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const text = tools(studio).getByRole('button', { name: 'Text', exact: true });
  const range = tools(studio).getByRole('button', { name: 'Range', exact: true });
  (await text.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(text).toHaveAttribute('aria-pressed', 'true');
  (await range.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(text).toHaveAttribute('aria-pressed', 'false');
  await expect.element(range).toHaveAttribute('aria-pressed', 'true');
  (await range.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(range).toHaveAttribute('aria-pressed', 'false');
  expect((await readChartDocument(studio)).annotations ?? []).toEqual([]);
});
