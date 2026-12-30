/** Exercises suggesting charts from a new chart's request: when the entry shows, drawing and picking candidates, and stopping a run. */

import candidates from '@openstudio/assistant/test/recordings/openai/session-candidates.json';
import { applyOperations } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import { afterEach, expect, it, vi } from 'vitest';
import { svgDataUrl } from '../shared/svg-data-url';
import { openStore } from '../store/open-store';
import { forgetProvider, openSentOptions } from '../test/assistant';
import { assistantChart, assistantTable } from '../test/assistant-projects';
import { holdChartLock } from '../test/chart-lock';
import { renderStudio } from '../test/studio';
import { readDocument } from '../test/visualize-step';
import { announceKeyChange } from './key-present';
import { forgetKey } from './keys/vault';
import {
  CAPTIONS,
  connect,
  HEADING,
  provider,
  suggest,
  TITLES,
} from './new-chart-suggest.test-support';

const FIRST_CALLS: OperationCall[] = [
  { name: 'text.set', input: { key: 'title', text: TITLES[0] } },
  {
    name: 'chartType.choose',
    input: {
      type: 'stacked-area',
      assignment: { labels: ['year'], values: ['revenue'], groupBy: ['company'] },
    },
  },
];

afterEach(async () => {
  await forgetKey('custom');
  announceKeyChange(false);
  vi.restoreAllMocks();
});

it('shows the entry only with a connection, rows and an editable Data step, and states whether rows are sent', async () => {
  provider();
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  const entry = studio.getByRole('region', { name: 'Assistant request' });
  await expect.element(entry).toBeVisible();
  await expect
    .element(entry.getByRole('button', { name: 'Suggest from this request' }))
    .toBeDisabled();
  await expect
    .element(entry.getByRole('button', { name: 'Suggest from this request' }))
    .toHaveAccessibleDescription('Enter a request to suggest charts.');
  await studio.getByRole('textbox', { name: HEADING }).fill('   ');
  await expect
    .element(entry.getByRole('button', { name: 'Suggest from this request' }))
    .toBeDisabled();
  const options = await openSentOptions(studio);
  await expect
    .element(
      options.getByText('Current chart rows: off.', {
        exact: true,
      }),
    )
    .toHaveTextContent('Current chart rows: off.');
  await options.getByText('Send rows for this chart', { exact: true }).click();
  await expect
    .element(
      options.getByText('Rows are sent for this chart.', {
        exact: true,
      }),
    )
    .toHaveTextContent('Rows are sent for this chart.');
  await studio.userEvent.keyboard('{Escape}');
  for (const step of ['Visualize', 'Publish']) {
    await studio.getByRole('link', { name: step, exact: true }).click();
    await expect
      .element(studio.getByRole('button', { name: 'Suggest from this request', exact: true }))
      .not.toBeInTheDocument();
    await studio.getByRole('link', { name: 'Data', exact: true }).click();
    await expect
      .element(entry.getByRole('button', { name: 'Suggest from this request' }))
      .toBeVisible();
  }
  await forgetProvider(studio);
  await expect.element(studio.getByRole('button', { name: 'Use an endpoint' })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Suggest from this request', exact: true }))
    .not.toBeInTheDocument();
  await connect(studio);
  await expect.element(entry).toBeVisible();
  const { store } = await openStore();
  const [chart] = await store.list();
  await holdChartLock(chart.id, true);
  await expect
    .element(studio.getByText('This chart is open in another tab.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Suggest from this request', exact: true }))
    .not.toBeInTheDocument();
});

it('removes the entry after importing a points-only map with no rows', async () => {
  provider();
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  const entry = studio.getByRole('region', { name: 'Assistant request' });
  await expect.element(entry).toBeVisible();
  const mapSpec = referencePatterns.find(({ id }) => id === 'map')?.spec;
  if (!mapSpec || !('type' in mapSpec) || mapSpec.type !== 'map') throw new Error('Missing map.');
  // A specifically authored points-only map tests importing a document with no source rows.
  const spec = {
    ...mapSpec,
    data: [],
    points: {
      data: [{ lat: 40, lon: -74 }],
      latitude: { field: 'lat', type: 'quantitative' },
      longitude: { field: 'lon', type: 'quantitative' },
    },
  };
  await studio
    .getByRole('banner')
    .getByRole('button', { name: /, document menu$/ })
    .click();
  await studio.getByRole('button', { name: 'View JSON', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  await dialog.getByRole('textbox', { name: 'JSON spec', exact: true }).fill(JSON.stringify(spec));
  await dialog.getByRole('button', { name: 'Apply document', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await expect.element(studio.getByText('Loading', { exact: true })).not.toBeInTheDocument();
  await expect
    .element(
      studio.getByText('No observations. Import data to start a visualization.', { exact: true }),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Suggest from this request', exact: true }))
    .not.toBeInTheDocument();
});

it.each(['chart', 'table'])(
  'draws each candidate from a %s, picks into Visualize and restores the whole chart with one named Undo',
  async (kind) => {
    provider();
    const project = kind === 'chart' ? assistantChart() : pastedProject(assistantTable);
    const studio = await renderStudio({ hash: '#/data', project });
    const before = await readDocument(studio);
    await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
    await connect(studio);
    await suggest(studio);
    const group = studio.getByRole('group', { name: 'Suggested charts' });
    await expect.element(group.getByRole('button', { name: TITLES[2], exact: true })).toBeEnabled();
    expect(
      group
        .getByRole('button')
        .elements()
        .map((button) => button.textContent),
    ).toEqual(TITLES.map((title, index) => `${title}${CAPTIONS[index]}`));
    const changed = applyOperations(project, FIRST_CALLS, { now: Date.now, newId: () => 'id' });
    if (!changed.ok) throw new Error(changed.message);
    const renamed = applyOperations(
      project,
      [{ name: 'data.renameColumn', input: { column: 'company', name: 'Firm' } }],
      { now: Date.now, newId: () => 'id' },
    );
    if (!renamed.ok) throw new Error(renamed.message);
    const specs = [changed.project.spec, project.spec, renamed.project.spec];
    for (const [index, title] of TITLES.entries()) {
      const button = group.getByRole('button', { name: title, exact: true });
      await expect.element(button).toHaveAccessibleDescription(CAPTIONS[index]);
      if (kind === 'table' && index > 0) {
        await expect
          .element(button.getByLabelText('table chart type sketch', { exact: true }))
          .toBeInTheDocument();
      } else {
        const svg = thumbnailFor(specs[index], { width: 280, height: 160 });
        if (!svg) throw new Error(`Expected an SVG thumbnail for ${title}.`);
        await expect
          .element(button.getByAltText('', { exact: true }))
          .toHaveAttribute('src', svgDataUrl(svg));
      }
    }
    const undo = studio.getByRole('button', { name: 'Undo', exact: true });
    await expect.element(undo).toBeDisabled();
    await group.getByRole('button', { name: TITLES[0], exact: true }).click();
    await expect
      .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
      .toHaveFocus();
    await expect
      .element(studio.getByRole('link', { name: 'Visualize', exact: true }))
      .toHaveAttribute('aria-current', 'step');
    await expect.element(undo).toHaveAccessibleDescription('Assistant: Revenue by company');
    expect(await readDocument(studio)).toEqual(changed.project.spec);
    await undo.click();
    expect(await readDocument(studio)).toEqual(before);
    await expect.element(undo).toBeDisabled();
    await studio.getByRole('link', { name: 'Data', exact: true }).click();
    await expect.element(group).toBeVisible();
    expect(
      group
        .getByRole('button')
        .elements()
        .map((button) => button.textContent),
    ).toEqual(TITLES.map((title, index) => `${title}${CAPTIONS[index]}`));
    await studio.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect.element(group).not.toBeInTheDocument();
    await undo.click();
    await group.getByRole('button', { name: TITLES[2], exact: true }).click();
    expect(await readDocument(studio)).toEqual({
      ...renamed.project.spec,
      chrome: { ...renamed.project.spec.chrome, title: 'Revenue by firm' },
    });
  },
);

it('Picks a finished suggestion while the next is still building', async () => {
  const network = provider(candidates.exchanges, 1);
  const project = assistantChart();
  const studio = await renderStudio({ hash: '#/data', project });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  await network.held;
  await expect
    .element(studio.getByText('1 chart suggestion ready.', { exact: true }))
    .toBeInTheDocument();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toHaveFocus();
  await expect
    .element(studio.getByText('This run · 390 tokens · $0.002', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('status', { name: 'Building Revenue trend', exact: true }))
    .toHaveTextContent('Building Revenue trend');
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: TITLES[0], exact: true })).toBeEnabled();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual([`${TITLES[0]}${CAPTIONS[0]}`]);
  await group.getByRole('button', { name: TITLES[0], exact: true }).click();
  await expect
    .element(studio.getByRole('link', { name: 'Visualize', exact: true }))
    .toHaveAttribute('aria-current', 'step');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Assistant: Revenue by company');
  const changed = applyOperations(project, FIRST_CALLS, { now: Date.now, newId: () => 'id' });
  if (!changed.ok) throw new Error(changed.message);
  expect(await readDocument(studio)).toEqual(changed.project.spec);
  network.release();
});

it('Picking mid-run stops the run', async () => {
  const network = provider(candidates.exchanges, 1);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  await network.held;
  const beforePick = structuredClone(network.requests);
  await studio
    .getByRole('group', { name: 'Suggested charts' })
    .getByRole('button', { name: TITLES[0], exact: true })
    .click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await expect
    .element(studio.getByRole('button', { name: 'Stop', exact: true }))
    .not.toBeInTheDocument();
  expect(network.requests).toEqual(beforePick);
  expect(network.aborted()).toBe(true);
  await studio.getByRole('button', { name: 'Edit request', exact: true }).click();
  await expect.element(request).toHaveValue('Show how revenue compares across companies');
  await request.fill('Update the title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('log').getByText('Here are three candidates.', { exact: true }))
    .toBeVisible();
  await expect.element(request).toBeEnabled();
  const messageRequests = structuredClone(network.requests);
  expect(messageRequests.slice(0, -1)).toEqual(beforePick);
  expect(messageRequests.at(-1)).toEqual(
    expect.objectContaining({
      messages: [
        expect.objectContaining({ role: 'system' }),
        expect.objectContaining({
          role: 'user',
          content: expect.stringContaining('Update the title'),
        }),
      ],
    }),
  );
  network.release();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Chart suggestions' }))
    .not.toBeInTheDocument();
  expect(network.requests).toEqual(messageRequests);
});

it('shows finished candidates during a run, stops through the composer and clears them without an edit', async () => {
  const network = provider(candidates.exchanges, 1);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: TITLES[0], exact: true })).toBeEnabled();
  await expect
    .element(studio.getByRole('status', { name: 'Building Revenue trend', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Clear suggestions' })).toBeDisabled();
  await studio.getByRole('button', { name: 'Stop', exact: true }).click();
  network.release();
  const edit = studio.getByRole('button', { name: 'Edit request', exact: true });
  await expect.element(edit).toHaveFocus();
  await edit.click();
  await expect
    .element(studio.getByRole('textbox', { name: HEADING }))
    .toHaveValue('Show how revenue compares across companies');
  await studio.getByRole('button', { name: 'Discard draft', exact: true }).click();
  await expect.element(group.getByRole('button', { name: TITLES[0], exact: true })).toBeEnabled();
  await expect
    .element(studio.getByRole('status', { name: 'Building Revenue trend', exact: true }))
    .not.toBeInTheDocument();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual([`${TITLES[0]}${CAPTIONS[0]}`]);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await studio.getByRole('button', { name: 'Clear suggestions', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: HEADING, exact: true })).toHaveFocus();
  await expect.element(group).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Clear suggestions' }))
    .not.toBeInTheDocument();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Assistant request', exact: true })
        .getByRole('button', { name: 'Suggest from this request' }),
    )
    .toBeDisabled();
});

it('offers chart help in Data only while connected and preserves an unsent request', async () => {
  const { requests } = provider();
  const studio = await renderStudio({ hash: '#/data' });
  const help = studio.getByRole('button', {
    name: 'Ask the assistant to suggest charts',
    exact: true,
  });
  const toggle = studio.getByRole('button', { name: 'Assistant', exact: true });
  await toggle.click();
  await expect.element(help).not.toBeInTheDocument();
  await connect(studio);
  await toggle.click();
  await help.click();
  const draft = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect
    .element(draft)
    .toHaveValue(
      'Suggest charts that show what this data says, each with a title and description.',
    );
  await draft.fill('Compare revenue for 2024');
  await toggle.click();
  await help.click();
  await expect.element(draft).toHaveValue('Compare revenue for 2024');
  expect(requests).toEqual([]);
  await forgetProvider(studio);
  await expect.element(help).not.toBeInTheDocument();
});
