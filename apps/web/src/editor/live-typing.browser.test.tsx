/** Live rail edits update the real chart and retain complete undo boundaries. */

import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { expect, test, vi } from 'vitest';
import { annotationRow } from '../test/annotate-step';
import { holdAutosave, runPendingAutosave, saveStatus } from '../test/autosave';
import { storedTitle } from '../test/chart-lock';
import { SAMPLE_TITLE } from '../test/document-menu';
import { annotatedProject } from '../test/fixtures/annotate-projects';
import { renderStudio } from '../test/studio';
import { preview, type Studio, sectionHead } from '../test/visualize-step';

const textbox = (studio: Studio, name: string) =>
  studio.getByRole('textbox', { name, exact: true });
const undo = (studio: Studio) => studio.getByRole('button', { name: 'Undo', exact: true });

async function annotate() {
  const studio = await renderStudio({ viewport: { width: 1440, height: 900 } });
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await expect.element(textbox(studio, 'Title')).toHaveValue(SAMPLE_TITLE);
  return studio;
}

test('Title updates on each key without dropping focus, remounting or replaying', async () => {
  const studio = await annotate();
  const chart = await preview(studio).findElement();
  await expect.poll(() => chart.querySelector('.oc-animate')).toBeNull();
  const svg = chart.querySelector('svg');
  expect(svg).not.toBeNull();
  const title = textbox(studio, 'Title');
  await title.fill('');
  let typed = '';
  for (const key of 'Rev') {
    typed += key;
    await studio.userEvent.type(title, key);
    await expect.element(preview(studio).getByText(typed, { exact: true })).toBeVisible();
    await expect.element(title).toHaveFocus();
    expect(svg?.isConnected).toBe(true);
    expect(chart.querySelector('svg')).toBe(svg);
    expect(chart.querySelector('.oc-animate')).toBeNull();
  }
  await studio.userEvent.type(title, 'enue growth');
  await expect.element(preview(studio).getByText('Revenue growth', { exact: true })).toBeVisible();
  await expect.element(title).toHaveFocus();
});

test('blur leaves one final named step; Undo and Redo restore chart and Title together', async () => {
  const studio = await annotate();
  await textbox(studio, 'Title').fill('Rev');
  await expect.element(preview(studio).getByText('Rev', { exact: true })).toBeVisible();
  await textbox(studio, 'Title').fill('Revenue growth');
  await studio.userEvent.tab();
  await expect
    .element(undo(studio))
    .toHaveAccessibleDescription('Set the title to “Revenue growth”');
  await vi.waitFor(
    async () => {
      await undo(studio).unhover();
      await undo(studio).hover();
      await expect
        .element(
          studio
            .getByRole('tooltip')
            .filter({ hasText: /^Undo: set the title to “Revenue growth”$/ }),
          { timeout: 1000 },
        )
        .toBeVisible();
    },
    { timeout: 10000, interval: 200 },
  );
  await undo(studio).click();
  await expect.element(preview(studio).getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  await expect.element(textbox(studio, 'Title')).toHaveValue(SAMPLE_TITLE);
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.element(preview(studio).getByText('Revenue growth', { exact: true })).toBeVisible();
  await expect.element(textbox(studio, 'Title')).toHaveValue('Revenue growth');
  await undo(studio).click();
  await expect.element(undo(studio)).toBeDisabled();
});

test('typing back to the original leaves the preceding Undo label unchanged', async () => {
  const studio = await annotate();
  await textbox(studio, 'Byline').fill('Graphics desk');
  await studio.userEvent.tab();
  await expect
    .element(undo(studio))
    .toHaveAccessibleDescription('Set the byline to “Graphics desk”');
  await textbox(studio, 'Title').fill('Rev');
  await expect.element(preview(studio).getByText('Rev', { exact: true })).toBeVisible();
  await textbox(studio, 'Title').fill(SAMPLE_TITLE);
  await studio.userEvent.tab();
  await expect.element(preview(studio).getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  await expect
    .element(undo(studio))
    .toHaveAccessibleDescription('Set the byline to “Graphics desk”');
});

test('two focus-to-blur edits produce two complete undo steps', async () => {
  const studio = await annotate();
  await textbox(studio, 'Title').fill('First title');
  await studio.userEvent.tab();
  await textbox(studio, 'Title').fill('Second title');
  await studio.userEvent.tab();
  await undo(studio).click();
  await expect.element(textbox(studio, 'Title')).toHaveValue('First title');
  await undo(studio).click();
  await expect.element(textbox(studio, 'Title')).toHaveValue(SAMPLE_TITLE);
  await expect.element(undo(studio)).toBeDisabled();
});

test('live Title autosaves while still focused and blur saves the complete text', async () => {
  const studio = await annotate();
  const id = location.hash.split('/')[2];
  holdAutosave();
  await textbox(studio, 'Title').fill('Rev');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saving$/);
  expect(await storedTitle(id)).toBe(SAMPLE_TITLE);
  await runPendingAutosave(studio);
  await expect.poll(() => storedTitle(id)).toBe('Rev');
  await expect.element(textbox(studio, 'Title')).toHaveFocus();
  await studio.userEvent.type(textbox(studio, 'Title'), 'enue growth');
  await studio.userEvent.tab();
  await expect.poll(() => storedTitle(id)).toBe('Revenue growth');
  await undo(studio).click();
  await expect.poll(() => storedTitle(id)).toBe(SAMPLE_TITLE);
});

test('clearing note Text updates live without a notice and leaves one undo step', async () => {
  const studio = await renderStudio({ project: annotatedProject() });
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await annotationRow(studio, 'Peak').click();
  const note = preview(studio).getByText('Peak', { exact: true });
  await expect.element(note).toBeVisible();
  await textbox(studio, 'Text').fill('');
  await expect.element(note).not.toBeInTheDocument();
  await expect.element(textbox(studio, 'Text')).toHaveFocus();
  await expect
    .element(studio.getByRole('status', { name: 'Notifications' }))
    .toMatchTextContent(/^$/);
  await studio.userEvent.tab();
  await expect.element(undo(studio)).toHaveAccessibleDescription('Edit the note “Peak”');
  await undo(studio).click();
  await expect.element(note).toBeVisible();
  await expect.element(textbox(studio, 'Text')).toHaveValue('Peak');
  await expect.element(undo(studio)).toBeDisabled();
});

test('typing note Text key by key names Undo from the start of the edit group', async () => {
  const studio = await renderStudio({ project: annotatedProject() });
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await annotationRow(studio, 'Peak').click();
  await textbox(studio, 'Text').click();
  await studio.userEvent.keyboard('{End}');
  let text = 'Peak';
  for (const key of ' high') {
    await studio.userEvent.keyboard(key);
    text += key;
    await expect.element(preview(studio).getByText(text, { exact: true })).toBeVisible();
    await expect.element(undo(studio)).toHaveAccessibleDescription('Edit the note “Peak”');
  }
  await studio.userEvent.tab();
  await expect.element(undo(studio)).toHaveAccessibleName('Undo');
  await expect.element(undo(studio)).toHaveAccessibleDescription('Edit the note “Peak”');
  await undo(studio).click();
  await expect.element(textbox(studio, 'Text')).toHaveValue('Peak');
});

test('Anchored at keeps a partial numeric anchor local until blur', async () => {
  const studio = await renderStudio({
    project: annotatedProject([
      { id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Peak' },
    ]),
  });
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await annotationRow(studio, 'Peak').click();
  const anchor = textbox(studio, 'Anchor revenue');
  const note = await preview(studio).getByText('Peak', { exact: true }).findElement();
  const position = note.getBoundingClientRect().y;
  await anchor.fill('2020');
  await expect.element(anchor).toHaveFocus();
  expect(note.getBoundingClientRect().y).toBe(position);
  await expect.element(undo(studio)).toBeDisabled();
  await studio.userEvent.tab();
  await expect.element(undo(studio)).toHaveAccessibleDescription('Move the note “Peak”');
  await expect
    .poll(
      () => preview(studio).getByText('Peak', { exact: true }).query()?.getBoundingClientRect().y,
    )
    .not.toBe(position);
});

test('axis title updates the chart before blur', async () => {
  const studio = await renderStudio();
  const head = sectionHead(studio, /^Vertical axis/);
  if ((await head.findElement()).getAttribute('aria-expanded') === 'false') await head.click();
  const title = textbox(studio, 'Y axis title');
  await title.fill('Annual revenue');
  await expect.element(preview(studio).getByText('Annual revenue', { exact: true })).toBeVisible();
  await expect.element(title).toHaveFocus();
});

test('an imported tooltip format refusal stays quiet until blur and keeps the label draft', async () => {
  const chart = structuredClone(revenueSpec);
  chart.encoding.tooltip = [
    { field: 'revenue', type: 'quantitative', title: 'Sales', format: 'lots' },
  ];
  const studio = await renderStudio({ project: newProject(chart) });
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await sectionHead(studio, /^Tooltips/).click();
  const label = textbox(studio, 'revenue label in the tooltip');
  await label.fill('Annual sales');
  // A frame after the field's queued apply makes the absence check meaningful.
  await new Promise(requestAnimationFrame);
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect.element(notice).not.toBeInTheDocument();
  await expect.element(label).toHaveFocus();
  await studio.userEvent.tab();
  await expect
    .element(
      notice
        .getByRole('status')
        .getByText('“lots” is not a number format, such as ,.1f.', { exact: true }),
    )
    .toBeVisible();
  await expect.element(label).toHaveValue('Annual sales');
  await expect.element(undo(studio)).toBeDisabled();
});

test('Column heading updates live and reconciles its cleared fallback on blur', async () => {
  const studio = await renderStudio();
  await studio
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('link', { name: 'Data', exact: true })
    .click();
  await studio.getByRole('button', { name: 'The details matter', exact: true }).click();
  await studio
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('link', { name: 'Visualize', exact: true })
    .click();
  await studio
    .getByRole('grid', { name: 'Columns', exact: true })
    .getByRole('row', { name: 'Price', exact: true })
    .getByRole('button', { name: 'Price', exact: true })
    .click();
  const heading = textbox(studio, 'Column heading');
  await heading.fill('Share price');
  await expect
    .element(preview(studio).getByRole('columnheader', { name: /^Share price\b/ }))
    .toBeVisible();
  await expect.element(heading).toHaveFocus();
  await heading.fill('');
  await expect
    .element(sectionHead(studio, 'price Column'))
    .toHaveAttribute('aria-expanded', 'true');
  await expect.element(heading).toHaveValue('');
  await studio.userEvent.tab();
  await expect.element(heading).toHaveValue('price');
});
