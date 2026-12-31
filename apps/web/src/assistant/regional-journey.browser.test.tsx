/** Keeps a local sales comparison separate from edits made before and after a library visit. */
import { newProject } from '@openstudio/core/project';
import { applyOk } from '@openstudio/core/test/fixtures/operation-assertions';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { beforeAll, expect, it } from 'vitest';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { findDataKeys } from '../test/find-data';
import { modelText, modelTools, stubCustomModel } from '../test/network/models';
import { savedProject } from '../test/opened-chart-id';
import { renderStudio } from '../test/studio';
import { preview } from '../test/visualize-step';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

const sales = [
  { Region: 'North', 2023: 80, 2024: 100 },
  { Region: 'South', 2023: 100, 2024: 90 },
  { Region: 'East', 2023: 40, 2024: 60 },
  { Region: 'West', 2023: 0, 2024: 12 },
];
const title = 'QA | Sales by region, 2024';
const color = 'Make just South orange. Leave everything else unchanged.';
const comparison = {
  shape: 'wide',
  label: 'Region',
  start: '2023',
  end: '2024',
  measure: 'absolute',
  ranking: 'largestGain',
};

async function regionalBars() {
  await findDataKeys({ openData: false });
  const { bodies } = stubCustomModel([
    () => modelTools([{ name: 'compare_values', input: comparison }]),
    () =>
      modelTools([
        { name: 'text_set', input: { key: 'title', text: title } },
        { name: 'axis_setTitle', input: { axis: 'x', title: '2024' } },
      ]),
    () => modelText('Updated both titles.'),
    () => modelTools([{ name: 'colors_setHighlight', input: { values: ['South'] } }]),
  ]);
  const table = newProject(tableSpec(sales, { chrome: { title: 'QA | Regional sales' } }));
  const { project } = applyOk(table, 'chartType.choose', {
    type: 'bar',
    assignment: { labels: ['Region'], values: ['2024'] },
  });
  const studio = await renderStudio({ project });
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  await button('Assistant').click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  const log = studio.getByRole('log', { name: 'Conversation' });
  const undo = studio
    .getByRole('main', { name: 'Canvas' })
    .getByRole('button', { name: 'Undo', exact: true });
  return { studio, button, request, log, undo, bodies };
}

async function labelAfterComparison() {
  const { studio, button, request, log, undo, bodies } = await regionalBars();
  await expect
    .element(studio.getByRole('button', { name: 'What is sent: Rows off', exact: true }))
    .toBeVisible();
  await request.fill('Double check the largest absolute gain. Who tied and by how much?');
  await button('Send').click();
  await expect
    .element(
      log.getByText('East and North tied for the largest absolute gain at +20.', { exact: true }),
    )
    .toBeVisible();
  await expect.element(undo).toBeDisabled();
  await request.fill(`Label the horizontal axis “2024” and set the title to “${title}”.`);
  await button('Send').click();
  await expect.element(undo).toHaveAccessibleDescription(`Assistant: Set the title to “${title}”`);
  const changes = log.getByRole('list', { name: 'What changed' });
  const labels = [`Set the title to “${title}”`, 'Set the horizontal axis title to “2024”'];
  const edits = () =>
    changes
      .getByRole('button')
      .elements()
      .map((b) => b.textContent);
  await expect.element(log.getByText('Updated both titles.', { exact: true })).toBeVisible();
  await expect.poll(edits).toEqual(labels);
  expect(bodies[1].messages.at(-2)).toEqual({ role: 'assistant', content: 'Calculated locally.' });
  return { studio, button, request, log, undo, bodies, edits, labels };
}

it('R restores the color draft and mapped year edits but only a marker for the local tie', async () => {
  const { studio, button, request, log, undo, bodies, edits, labels } =
    await labelAfterComparison();
  // The same chart restores the draft and change links, but the local result stays out of storage.
  await request.fill(color);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: title, exact: true }).click();
  await button('Assistant').click();
  await expect.element(request).toHaveValue(color);
  await expect
    .element(
      log.getByText(
        'Calculated locally. Use Compare values to recalculate with the current chart.',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(edits()).toEqual(labels);
  await expect.element(preview(studio).getByText(title, { exact: true })).toBeVisible();
  expect(bodies).toHaveLength(3);
  const before = await savedProject();
  await button('Send').click();
  await expect
    .element(log.getByText('This will mute the other bars.', { exact: true }))
    .toBeVisible();
  await button('Cancel').click();
  await expect
    .element(log.getByText(/Skipped “.+” and the rest of the request. Nothing changed./))
    .toBeVisible();
  await expect.element(undo).toBeDisabled();
  expect(await savedProject()).toEqual(before);
  expect(bodies).toHaveLength(4);
});
