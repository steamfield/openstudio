/** Rows-to-chart guidance through the real editor, sessions and external network boundary. */
import { pendingTableProject } from '@openstudio/core/new-chart';
import { parseProject } from '@openstudio/core/project';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { beforeAll, expect, it, onTestFinished } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import {
  openSentOptions,
  seeSentPreview,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import {
  buildFindDataChart,
  findDataKeys,
  proposalAnswers,
  QUESTION,
  sendFindData,
} from '../test/find-data';
// Authored note ids (peak/later) are the saved change refs these cases exercise.
import { annotatedProject } from '../test/fixtures/annotate-projects';
import {
  answerHosts,
  hostIn,
  modelText,
  modelTools,
  stubFindDataModel,
} from '../test/network/models';
import { candidates, openData } from '../test/one-composer';
import { renderStudio } from '../test/studio';
import { readDocument, sectionHead } from '../test/visualize-step';
import { buildTurnMessage } from './assistant-preview';
import { forgetKey, keepKey } from './keys/vault';
import { connect } from './new-chart-suggest.test-support';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

const HEADING = 'Next step';
const SENTENCE =
  'The assistant can suggest charts with a title and description, or you can choose a chart type in Visualize.';
const CHOOSE_SENTENCE = 'Choose a chart type in Visualize.';
const RENT_TABLE = dataTable([
  { State: 'Illinois', Rent: 1200 },
  { State: 'Wisconsin', Rent: 1000 },
]);
const RATE_TABLE = dataTable([
  { year: 2024, Rate: 4 },
  { year: 2025, Rate: 5 },
]);
const EXAMPLES = [
  'Show Rent by State as a bar chart',
  'Write a title and description that say what the data shows',
];

it('Clearing the request kept by Use this data leaves the empty chat guidance', async () => {
  await findDataKeys();
  stubFindDataModel([...proposalAnswers()]);
  openData();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  const use = panel.getByRole('button', { name: 'Use this data', exact: true });
  await expect.element(use).toBeEnabled();
  await request.fill('Only rents in 2025');
  await expect.element(request).toHaveValue('Only rents in 2025');
  await panel.getByRole('button', { name: 'Use reviewed request', exact: true }).click();
  await use.click();
  await expect
    .element(
      studio.getByRole('grid', { name: 'Data editor' }).getByText('Illinois', { exact: true }),
    )
    .toBeVisible();
  await expect.element(request).toHaveValue(QUESTION);
  await expect.element(panel.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
  await panel.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect.element(request).toHaveValue('');
  await expect.element(panel.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  const next = panel.getByRole('region', { name: 'Next step', exact: true });
  await expect.element(next.getByRole('heading', { name: HEADING, exact: true })).toBeVisible();
  await expect
    .poll(() => next.element().textContent)
    .toBe(
      `${HEADING}${SENTENCE}Explore chart ideasChoose a chart typeOr ask for something specific${EXAMPLES.join('')}`,
    );
  expect(
    next
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(['Explore chart ideas', 'Choose a chart type', ...EXAMPLES]);
});

/** Opens the assistant on a rent table's Data step, where the empty chat shows its guidance. */
async function rentGuidance() {
  const studio = await renderStudio({ project: pastedProject(RENT_TABLE), hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  const next = panel.getByRole('region', { name: 'Next step', exact: true });
  await expect
    .poll(() => next.element().textContent)
    .toBe(
      `${HEADING}${SENTENCE}Explore chart ideasChoose a chart typeOr ask for something specific${EXAMPLES.join('')}`,
    );
  return { studio, panel, request, next };
}

it('an example request fills and focuses the composer without sending', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  const { request, next } = await rentGuidance();
  for (const example of EXAMPLES) {
    await next.getByRole('button', { name: example, exact: true }).click();
    await expect.element(request).toHaveValue(example);
    await expect.element(request).toHaveFocus();
  }
  expect(model.bodies).toEqual([]);
});

it('an example request waits beside a draft the author has edited', async () => {
  await findDataKeys();
  stubFindDataModel([]);
  const { studio, request, next } = await rentGuidance();
  await next.getByRole('button', { name: EXAMPLES[0], exact: true }).click();
  await request.fill(`${EXAMPLES[0]}, highest first`);
  await next.getByRole('button', { name: EXAMPLES[1], exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Use suggestion', exact: true }))
    .toBeVisible();
  await expect.element(request).toHaveValue(`${EXAMPLES[0]}, highest first`);
  await studio.getByRole('button', { name: 'Use suggestion', exact: true }).click();
  await expect.element(request).toHaveValue(EXAMPLES[1]);
});

it('What is sent previews the exact request behind the Next step’s Explore chart ideas', async () => {
  await findDataKeys();
  const model = stubFindDataModel([() => modelText('Done.')]);
  const { studio, next } = await rentGuidance();
  await seeSentPreview(studio);
  await studio
    .getByRole('radiogroup', { name: 'Preview action' })
    .getByText('Explore chart ideas', { exact: true })
    .click();
  const body = studio.getByRole('region', { name: 'Request body', exact: true });
  await expect.element(body).toBeVisible();
  const preview = JSON.parse(body.element().textContent ?? '');
  expect(model.bodies).toEqual([]);
  await studio.getByRole('button', { name: 'Close', exact: true }).click();
  await next.getByRole('button', { name: 'Explore chart ideas', exact: true }).click();
  await expect.poll(() => model.bodies).toEqual([preview]);
});

it('What is sent has no Next step request once the guidance only offers examples', async () => {
  await findDataKeys();
  stubFindDataModel([]);
  const { studio, next } = await rentGuidance();
  await next.getByRole('button', { name: 'Choose a chart type', exact: true }).click();
  await studio
    .getByRole('grid', { name: 'Bars', exact: true })
    .getByRole('row', { name: 'Bar', exact: true })
    .click();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expect.element(next.getByRole('list', { name: 'Example requests' })).toBeVisible();
  await expect
    .element(next.getByRole('button', { name: 'Explore chart ideas' }))
    .not.toBeInTheDocument();
  await seeSentPreview(studio);
  const actions = studio.getByRole('radiogroup', { name: 'Preview action' });
  await expect
    .element(actions.getByText('Suggest from this request', { exact: true }))
    .toBeVisible();
  await expect
    .element(actions.getByText('Explore chart ideas', { exact: true }))
    .not.toBeInTheDocument();
});

it('Choose a chart type opens the Chart type tab and drops Explore chart ideas from the guidance', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  const { studio, next } = await rentGuidance();
  await next.getByRole('button', { name: 'Choose a chart type', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Chart type', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(next).toBeVisible();
  await expect
    .element(next.getByRole('button', { name: 'Explore chart ideas', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .poll(() => next.element().textContent)
    .toBe(
      `${HEADING}${CHOOSE_SENTENCE}Choose a chart typeOr ask for something specific${EXAMPLES.join('')}`,
    );
  expect(model.bodies).toEqual([]);
});

it('a chat draft survives Choose a chart type and moving between steps', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  const { studio, request, next } = await rentGuidance();
  await request.fill('Keep this chat draft');
  await next.getByRole('button', { name: 'Choose a chart type', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Chart type', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(request).toHaveValue('Keep this chat draft');
  await studio.getByRole('link', { name: /^Publish/ }).click();
  await expect.element(next).toBeVisible();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expect.element(request).toHaveValue('Keep this chat draft');
  expect(model.bodies).toEqual([]);
});

it('Explore chart ideas sends the saved chart with its request and lists the suggested charts', async () => {
  await findDataKeys();
  const model = stubFindDataModel(candidates());
  const { panel, request, next } = await rentGuidance();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart route');
  const { store } = await openStore();
  const saved = await store.get(route.id);
  if (!saved) throw new Error('Expected saved chart');
  await request.fill('Leave my draft alone');
  await next.getByRole('button', { name: 'Explore chart ideas', exact: true }).click();
  const group = panel.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: 'Table', exact: true })).toBeEnabled();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(['ComparisonCompares companies', 'RankingRanks companies', 'TableLists companies']);
  await expect.element(next).not.toBeInTheDocument();
  await expect.element(request).toHaveValue('Leave my draft alone');
  expect(model.bodies[0].messages.filter(({ role }) => role === 'user')).toEqual([
    {
      role: 'user',
      content: buildTurnMessage(
        parseProject(saved.body),
        false,
        'Suggest charts that show what this data says, each with a title and description.',
      ).text,
    },
  ]);
});

it('empty guidance disappears after Send and stays absent for a restored conversation and a chart without data', async () => {
  await findDataKeys();
  const model = stubFindDataModel([() => modelText('Revenue differs across companies.')]);
  // A plain table still has guidance; the revenue sample is a finished line chart, which has none.
  const studio = await renderStudio({
    project: pastedProject(RATE_TABLE),
    hash: '#/data',
    charts: [pendingTableProject('No data')],
  });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const next = panel.getByRole('heading', { name: HEADING, exact: true });
  await expect.element(next).toBeVisible();
  await panel.getByRole('textbox', { name: 'Request', exact: true }).fill('Explain this data');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(panel.getByRole('log', { name: 'Conversation' }))
    .toHaveTextContent('Explain this dataRevenue differs across companies.');
  await expect.element(next).not.toBeInTheDocument();
  const sent = structuredClone(model.bodies);
  const chartHash = location.hash;
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect.element(panel).not.toBeInTheDocument();
  location.hash = chartHash;
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect
    .element(panel.getByRole('log', { name: 'Conversation' }))
    .toHaveTextContent('Explain this dataRevenue differs across companies.');
  await expect.element(next).not.toBeInTheDocument();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect.element(panel).not.toBeInTheDocument();
  const { store } = await openStore();
  const empty = (await store.list()).find(({ title }) => title === 'No data');
  if (!empty) throw new Error('Expected empty chart');
  location.hash = `#/chart/${empty.id}/data`;
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect
    .element(panel.getByText('This chart is waiting for data.', { exact: true }))
    .toBeVisible();
  await expect.element(next).not.toBeInTheDocument();
  expect(model.bodies).toEqual(sent);
});

it('empty guidance explains a missing model and is removed in a viewer', async () => {
  await findDataKeys({ model: false });
  await forgetKey('openrouter');
  await keepKey('openrouter', 'test-openrouter-key', { remember: false });
  const bodies: unknown[] = [];
  answerHosts(hostIn('openrouter.ai'), async (request) => {
    if (request.method === 'GET')
      return Response.json({
        data: [{ id: 'test-model', name: 'Test model', supported_parameters: ['tools'] }],
      });
    bodies.push(await request.json());
    return modelText();
  });
  onTestFinished(async () => {
    await forgetKey('openrouter');
  });
  const model = { bodies };
  const studio = await renderStudio({
    project: pastedProject(RATE_TABLE),
    hash: '#/data',
  });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const next = panel.getByRole('region', { name: 'Next step', exact: true });
  await expect.element(next.getByRole('heading', { name: HEADING, exact: true })).toBeVisible();
  await expect
    .element(next.getByRole('button', { name: 'Explore chart ideas', exact: true }))
    .toBeDisabled();
  await expect
    .element(next.getByRole('button', { name: 'Explore chart ideas', exact: true }))
    .toHaveAccessibleDescription('Choose a model to send');
  await expect.element(next.getByText('Choose a model to send', { exact: true })).toBeVisible();
  expect(model.bodies).toEqual([]);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart route');
  await holdChartLock(route.id, true);
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeDisabled();
  await expect.element(next).not.toBeInTheDocument();
  expect(model.bodies).toEqual([]);
});

it('After picking a suggested chart, the next step no longer asks to choose a chart type', async () => {
  await findDataKeys();
  const model = stubFindDataModel([
    () =>
      modelTools([
        {
          name: 'start_candidate',
          input: { title: 'Rates over time', caption: 'Shows the trend' },
        },
        {
          name: 'chartType_choose',
          input: { type: 'line', assignment: { labels: ['year'], values: ['Rate'] } },
        },
      ]),
  ]);
  const studio = await renderStudio({
    project: pastedProject(RATE_TABLE),
    hash: '#/data',
  });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const next = panel.getByRole('region', { name: 'Next step', exact: true });
  await next.getByRole('button', { name: 'Choose a chart type', exact: true }).click();
  await expect
    .poll(() => next.element().textContent)
    .toBe(
      `${HEADING}${CHOOSE_SENTENCE}Choose a chart typeOr ask for something specificShow Rate by year as a line chartWrite a title and description that say what the data shows`,
    );
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await next.getByRole('button', { name: 'Explore chart ideas', exact: true }).click();
  const suggestions = panel.getByRole('group', { name: 'Suggested charts' });
  await suggestions.getByRole('button', { name: 'Rates over time', exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Chart preview', exact: true })
        .getByRole('img', { name: /^Line chart/ }),
    )
    .toBeVisible();
  expect(model.bodies.map(({ tools }) => tools.map((tool) => tool.function.name).sort())).toEqual([
    ['chartType_choose', 'start_candidate', 'text_set'],
  ]);
  const preview = studio.getByRole('region', { name: 'Chart preview' });
  await expect.element(preview.getByText('Rates over time', { exact: true })).toBeVisible();
  await expect.element(preview.getByText('Shows the trend', { exact: true })).toBeVisible();
  await expect.element(next).toHaveTextContent('Next stepAsk for a change, or ask about the data.');
});

it('choosing a chart type and writing its description leaves only row-sharing offers', async () => {
  await findDataKeys();
  stubFindDataModel([]);
  const studio = await renderStudio({ project: pastedProject(RATE_TABLE) });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const next = panel.getByRole('region', { name: 'Next step', exact: true });
  await expect
    .element(next.getByRole('button', { name: 'Choose a chart type', exact: true }))
    .toBeVisible();
  await studio.getByRole('tab', { name: 'Chart type', exact: true }).click();
  await studio
    .getByRole('grid', { name: 'Lines and areas', exact: true })
    .getByRole('row', { name: 'Line', exact: true })
    .click();
  await expect
    .poll(() => next.element().textContent)
    .toBe(
      'Next stepAsk for something specificWrite a title and description that say what the data shows',
    );
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Description', exact: true })
    .fill('Rates across two years');
  await expect.element(next).toHaveTextContent('Next stepAsk for a change, or ask about the data.');
  const options = await openSentOptions(studio);
  await options.getByText('Send rows for this chart', { exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .poll(() => next.element().textContent)
    .toBe('Next stepAsk for something specificPoint out the highest Rate');
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill('Keep this request');
  await next.getByRole('button', { name: 'Point out the highest Rate', exact: true }).click();
  await expect.element(request).toHaveValue('Keep this request');
  await panel.getByRole('button', { name: 'Use suggestion', exact: true }).click();
  await expect
    .element(panel.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('Point out the highest Rate');
  const rows = await openSentOptions(studio);
  await rows.getByText('Send rows for this chart', { exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(next).toHaveTextContent('Next stepAsk for a change, or ask about the data.');
  await expect
    .element(panel.getByText('Or ask for something specific', { exact: true }))
    .not.toBeInTheDocument();
});

it('A stale change row explains itself under the row', async () => {
  await findDataKeys();
  stubFindDataModel([
    () =>
      modelTools([
        {
          name: 'annotation_update',
          input: { ref: 'annotation:later', changes: { text: 'Updated note' } },
        },
        { name: 'text_set', input: { key: 'title', text: 'A chart title' } },
      ]),
    () => modelText('Updated the chart.'),
  ]);
  const studio = await renderStudio({
    project: annotatedProject(),
    viewport: { width: 1440, height: 900 },
  });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel
    .getByRole('textbox', { name: 'Request', exact: true })
    .fill('Update the note and title');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  const changes = panel.getByRole('list', { name: 'What changed', exact: true });
  const change = changes.getByRole('button', { name: 'Edit the note “Later”', exact: true });
  await change.click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Text', exact: true }))
    .toHaveValue('Updated note');
  await studio.getByRole('button', { name: 'Remove Updated note', exact: true }).click();
  await expect
    .element(studio.getByRole('grid', { name: 'Annotations', exact: true }))
    .toHaveTextContent('PeakTextRemove');
  await change.click();
  const row = changes.getByRole('group', { name: 'Edit the note “Later”', exact: true });
  await expect
    .poll(() => row.query()?.textContent)
    .toBe('Edit the note “Later”That part of the chart is gone.');
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }))
    .not.toBeInTheDocument();
  await changes
    .getByRole('button', { name: 'Set the title to “A chart title”', exact: true })
    .click();
  await expect.poll(() => row.query()?.textContent).toBe('Edit the note “Later”');
  await change.click();
  await expect
    .poll(() => row.query()?.textContent)
    .toBe('Edit the note “Later”That part of the chart is gone.');
  await panel.getByRole('button', { name: 'Assistant options', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'New conversation', exact: true }).click();
  await expect.element(changes).not.toBeInTheDocument();
});

it.each([
  {
    operation: 'annotation.remove',
    tool: 'annotation_remove',
    project: () => annotatedProject(),
    input: { ref: 'annotation:later' },
    label: 'Remove the note “Later”',
    tab: 'Annotate',
    section: 'Annotations',
  },
  {
    operation: 'tableColumn.hide',
    tool: 'tableColumn_hide',
    project: () =>
      pastedProject(
        dataTable([
          { State: 'Illinois', Rate: 5 },
          { State: 'Wisconsin', Rate: 4 },
        ]),
      ),
    input: { ref: 'column:Rate' },
    label: 'Hide the Rate column',
    tab: 'Refine',
    section: 'Columns',
  },
])(
  'a removing change row still opens its section: $operation',
  async ({ tool, project, input, label, tab, section }) => {
    await findDataKeys();
    stubFindDataModel([
      () => modelTools([{ name: tool, input }]),
      () => modelText('Removed the part.'),
    ]);
    const studio = await renderStudio({
      project: project(),
      viewport: { width: 1440, height: 900 },
    });
    await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
    const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
    await panel.getByRole('textbox', { name: 'Request', exact: true }).fill('Remove this part');
    await panel.getByRole('button', { name: 'Send', exact: true }).click();
    const row = panel
      .getByRole('list', { name: 'What changed', exact: true })
      .getByRole('group', { name: label, exact: true });
    // A missing row is normal while the reply runs. Avoid building a full page error
    // snapshot on every poll, which competes with the streamed reply on a busy host.
    await expect.poll(() => row.query()?.textContent).toBe(label);
    await expect
      .element(panel.getByRole('log', { name: 'Conversation', exact: true }))
      .toHaveAttribute('aria-busy', 'false');
    await studio.getByRole('tab', { name: tab, exact: true }).click();
    const head = sectionHead(studio, new RegExp(`^${section}(?: |$)`));
    await expect.element(head).toHaveAttribute('aria-expanded', 'true');
    if (section === 'Annotations') {
      await expect
        .poll(
          () =>
            studio.getByRole('grid', { name: 'Annotations', exact: true }).element().textContent,
        )
        .toBe('PeakTextRemove');
    } else {
      await expect
        .element(studio.getByRole('checkbox', { name: 'Show Rate', exact: true }))
        .not.toBeChecked();
    }
    await head.click();
    await expect.element(head).toHaveAttribute('aria-expanded', 'false');
    await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
    await row.getByRole('button', { name: label, exact: true }).click();
    await expect
      .element(studio.getByRole('tab', { name: tab, exact: true }))
      .toHaveAttribute('aria-selected', 'true');
    await expect.element(head).toHaveAttribute('aria-expanded', 'true');
    await expect
      .element(
        studio
          .getByRole('heading', { name: `${section} Clear the mark`, exact: true })
          .getByRole('button', { name: 'Clear the mark', exact: true }),
      )
      .toBeVisible();
    await expect.poll(() => row.query()?.textContent).toBe(label);
    await expect
      .element(studio.getByRole('region', { name: 'Notification', exact: true }))
      .not.toBeInTheDocument();
  },
);

it('a truncated default suggestion still offers a local chart without changing the table', async () => {
  await findDataKeys();
  stubFindDataModel([
    () =>
      new Response(
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n',
        { headers: { 'content-type': 'text/event-stream' } },
      ),
  ]);
  const { studio, panel, next } = await rentGuidance();
  await next.getByRole('button', { name: 'Explore chart ideas', exact: true }).click();
  const section = panel.getByRole('region', { name: 'Chart suggestions' });
  await expect
    .element(section.getByRole('status'))
    .toHaveTextContent(
      'The model reached its answer length limit. OpenStudio suggested a chart from your columns.',
    );
  const choice = section.getByRole('button', { name: 'Bar chart', exact: true });
  await expect.element(choice).toHaveAccessibleDescription('Suggested by OpenStudio');
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await choice.click();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Chart preview' })
        .getByRole('img', { name: /^Bar chart/ }),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Assistant: Bar chart');
});

it('a prose-only default suggestion offers a local chart and dismissal leaves it pickable', async () => {
  await findDataKeys();
  stubFindDataModel([() => modelText('Try a bar chart.')]);
  const { panel, next } = await rentGuidance();
  await next.getByRole('button', { name: 'Explore chart ideas', exact: true }).click();
  const section = panel.getByRole('region', { name: 'Chart suggestions' });
  await expect
    .element(section.getByRole('status'))
    .toHaveTextContent(
      'The model didn’t suggest a chart. OpenStudio suggested a chart from your columns.',
    );
  await section.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect
    .element(section.getByRole('button', { name: 'Bar chart', exact: true }))
    .toHaveAccessibleDescription('Suggested by OpenStudio');
});

it('dismissing a suggestion warning lets a running chat reply finish', async () => {
  await findDataKeys();
  const answer = Promise.withResolvers<Response>();
  onTestFinished(() => answer.resolve(modelText()));
  stubFindDataModel([() => modelText('Try a bar chart.'), () => answer.promise]);
  const { panel, request, next } = await rentGuidance();
  await next.getByRole('button', { name: 'Explore chart ideas', exact: true }).click();
  const dismiss = panel.getByRole('button', { name: 'Dismiss notification' });
  await expect.element(dismiss).toBeVisible();
  await request.fill('Which states are in the table?');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(panel.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await dismiss.click();
  answer.resolve(modelText('Illinois and Wisconsin.'));
  await expect
    .element(panel.getByRole('log'))
    .toHaveTextContent('Which states are in the table?Illinois and Wisconsin.');
  await expect.element(dismiss).not.toBeInTheDocument();
});

it('a text-only table without a local suggestion offers retry and leaves the table intact', async () => {
  await findDataKeys();
  stubFindDataModel([() => modelText('No chart available.')]);
  const studio = await renderStudio({
    project: pastedProject(dataTable([{ State: 'Illinois' }, { State: 'Wisconsin' }])),
    hash: '#/data',
  });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel
    .getByRole('region', { name: 'Next step' })
    .getByRole('button', { name: 'Explore chart ideas' })
    .click();
  const section = panel.getByRole('region', { name: 'Chart suggestions' });
  await expect
    .element(
      section.getByText(
        'The model didn’t suggest a chart. OpenStudio couldn’t find a chart for these columns.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(section.getByRole('button', { name: 'Try again' })).toBeEnabled();
  await expect
    .element(section.getByRole('group', { name: 'Suggested charts' }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

it('Exploring ideas on the Data shortcut previews chart choices without editing the chart', async () => {
  const model = stubFindDataModel(candidates());
  await findDataKeys({ model: false, openData: false });
  const studio = await renderStudio({ hash: '#/data' });
  const before = await readDocument(studio);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await studio.getByRole('button', { name: 'Close the assistant' }).click();
  await studio.getByRole('button', { name: 'Ask the assistant to suggest charts' }).click();
  const next = studio.getByRole('region', { name: 'Next step' });
  await expect.element(next.getByRole('button', { name: 'Explore chart ideas' })).toBeEnabled();
  expect(model.bodies).toEqual([]);
  await next.getByRole('button', { name: 'Explore chart ideas', exact: true }).click();
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: 'Table', exact: true })).toBeEnabled();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(['ComparisonCompares companies', 'RankingRanks companies', 'TableLists companies']);
  expect(await readDocument(studio)).toEqual(before);
});

it('Send from Data chart help builds a chart in one request', async () => {
  await findDataKeys();
  const model = stubFindDataModel([
    () =>
      modelTools([
        {
          name: 'start_candidate',
          input: { title: 'Rates over time', caption: 'Shows the trend' },
        },
        {
          name: 'chartType_choose',
          input: { type: 'line', assignment: { labels: ['year'], values: ['Rate'] } },
        },
      ]),
  ]);
  const studio = await renderStudio({
    project: pastedProject(RATE_TABLE),
    hash: '#/data',
  });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('button', { name: 'Ask the assistant to suggest charts' }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  const suggestions = panel.getByRole('group', { name: 'Suggested charts' });
  await suggestions.getByRole('button', { name: 'Rates over time', exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Chart preview', exact: true })
        .getByRole('img', { name: /^Line chart/ }),
    )
    .toBeVisible();
  expect(model.bodies.map(({ tools }) => tools.map((tool) => tool.function.name).sort())).toEqual([
    ['chartType_choose', 'start_candidate', 'text_set'],
  ]);
  const preview = studio.getByRole('region', { name: 'Chart preview' });
  await expect.element(preview.getByText('Rates over time', { exact: true })).toBeVisible();
  await expect.element(preview.getByText('Shows the trend', { exact: true })).toBeVisible();
});

it('an empty conversation on a finished chart still suggests a next step', async () => {
  await findDataKeys();
  stubFindDataModel([]);
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await expect
    .element(studio.getByRole('region', { name: 'Next step' }))
    .toHaveTextContent('Next stepAsk for a change, or ask about the data.');
});
