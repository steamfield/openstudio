/** Exercises the single request field through the real panel, editor and session. */
import { buildAssistantContext, renderContext } from '@openstudio/core/assistant/context';
import { beforeAll, expect, it } from 'vitest';
import { parseAppRoute } from '../app/routes';
import {
  connectEndpoint,
  forgetProvider,
  openProviderMenu,
  openSentOptions,
  seeSentPreview,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { assistantChart } from '../test/assistant-projects';
import { holdChartLock } from '../test/chart-lock';
import { buildFindDataChart, findDataKeys, proposalAnswers, sendFindData } from '../test/find-data';
import { modelText, stubFindDataModel } from '../test/network/models';
import {
  assertComposerFrame,
  candidates,
  findDataScenario,
  listedModel,
  openData,
  readyCandidates,
  replyWithCost,
  singleRequest,
} from '../test/one-composer';
import { renderStudio } from '../test/studio';
import { goToStep } from '../test/visualize-step';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

const REQUEST = 'Compare revenue across companies';
const TITLES = ['Comparison', 'Ranking', 'Table'];
const CAPTIONS = ['Compares companies', 'Ranks companies', 'Lists companies'];

it.each(['setup', 'Visualize', 'Data', 'suggestions', 'viewer'] as const)(
  'one request field ends the panel in %s',
  async (state) => {
    await findDataKeys({ model: false });
    stubFindDataModel(candidates());
    const studio = await renderStudio({
      hash: state === 'setup' || state === 'Visualize' ? '#/visualize/refine' : '#/data',
    });
    await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
    if (state === 'setup') {
      await expect
        .element(studio.getByRole('button', { name: 'Use an endpoint', exact: true }))
        .toBeVisible();
      await singleRequest(studio, false, false);
      return;
    }
    await studio.getByRole('button', { name: 'Close the assistant', exact: true }).click();
    await connectEndpoint(studio);
    const request = studio.getByRole('textbox', { name: 'Request', exact: true });
    await expect.element(request).toBeEnabled();
    if (state === 'suggestions') {
      await request.fill(REQUEST);
      await studio
        .getByRole('region', { name: 'Assistant request', exact: true })
        .getByRole('button', { name: 'Suggest from this request', exact: true })
        .click();
      await readyCandidates(studio);
    }
    if (state === 'viewer') {
      const route = parseAppRoute(location.hash);
      if (route.name !== 'chart') throw new Error('Expected chart route.');
      await holdChartLock(route.id, true);
      await expect.element(request).toBeDisabled();
    }
    await singleRequest(studio, true, false);
  },
);

it.each(['OpenData setup', 'model setup', 'running', 'plan', 'reply', 'error'] as const)(
  'one request field ends the panel during find data: %s',
  async (state) => {
    const { studio, model } = await findDataScenario(state);
    const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
    const request = panel.getByRole('textbox', { name: 'Request', exact: true });
    if (state === 'plan')
      await expect.element(panel.getByRole('region', { name: 'Data plan' })).toBeVisible();
    if (state === 'reply')
      await expect
        .element(panel.getByRole('article', { name: 'Assistant reply' }))
        .toHaveTextContent('No matching data. Ask about states.');
    if (state === 'error')
      await expect
        .element(panel.getByRole('alert'))
        .toHaveTextContent(
          'Custom endpoint declined the request: out of credit. Add credit or choose another model.Retry',
        );
    if (state.endsWith('setup')) {
      await expect.element(request).toBeDisabled();
      request
        .element()
        .dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        );
      await expect.element(panel.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
      expect(model.bodies).toEqual([]);
    }
    if (state === 'running') {
      await expect.element(panel.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
      await request.fill('Later request');
      await studio.userEvent.keyboard('{Enter}');
      await expect.element(request).toHaveValue('Later request');
      await expect.element(panel.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
    }
    await expect
      .element(panel.getByRole('button', { name: 'Suggest from this request', exact: true }))
      .not.toBeInTheDocument();
    await singleRequest(studio, true, state !== 'model setup');
    if (state === 'running') await panel.getByRole('button', { name: 'Stop', exact: true }).click();
  },
);

it('Suggest from this request clears the shared draft and adds candidates above it without a transcript entry; Send adds a reply', async () => {
  await findDataKeys({ model: false });
  const model = stubFindDataModel([
    ...candidates(),
    () => modelText('Revenue differs across companies.'),
  ]);
  const project = assistantChart();
  const studio = await renderStudio({ hash: '#/data', project });
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill(REQUEST);
  await studio
    .getByRole('region', { name: 'Assistant request', exact: true })
    .getByRole('button', { name: 'Suggest from this request', exact: true })
    .click();
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: 'Table', exact: true })).toBeEnabled();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(TITLES.map((title, index) => `${title}${CAPTIONS[index]}`));
  await expect.element(request).toHaveValue('');
  await expect
    .element(studio.getByRole('log', { name: 'Conversation' }).getByRole('article'))
    .not.toBeInTheDocument();
  expect(
    Boolean(
      group.element().compareDocumentPosition(request.element()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  ).toBe(true);
  await singleRequest(studio, true, false);
  expect(model.bodies[0].messages.filter(({ role }) => role === 'user')).toEqual([
    {
      role: 'user',
      content: `${renderContext(buildAssistantContext(project, { sendRows: false }))}\n\nAuthor request:\n${REQUEST}`,
    },
  ]);
  await studio.getByRole('button', { name: 'Clear suggestions', exact: true }).click();
  await expect.element(group).not.toBeInTheDocument();
  await expect.element(request).toHaveFocus();
  await studio.getByRole('button', { name: 'Edit request', exact: true }).click();
  await expect.element(request).toHaveValue(REQUEST);
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.getByRole('log', { name: 'Conversation' }))
    .toHaveTextContent(`${REQUEST}Revenue differs across companies.`);
  await expect.element(group).not.toBeInTheDocument();
});

it('rows and request preview stay with both composer actions', async () => {
  await findDataKeys({ model: false });
  const model = stubFindDataModel([...candidates(), () => modelText('Rows received.')]);
  const project = assistantChart();
  const studio = await renderStudio({ hash: '#/data', project });
  await connectEndpoint(studio);
  const composer = studio.getByRole('region', { name: 'Assistant request' });
  const request = composer.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  const options = await openSentOptions(studio);
  await options.getByText('Send rows for this chart', { exact: true }).click();
  await expect
    .element(options.getByRole('switch', { name: 'Send rows for this chart' }))
    .toBeChecked();
  await expect
    .element(options.getByText('Rows are sent for this chart.', { exact: true }))
    .toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await singleRequest(studio, true, false);
  const content = `${renderContext(buildAssistantContext(project, { sendRows: true }))}\n\nAuthor request:\n${REQUEST}`;
  for (const action of ['Suggest from this request', 'Send']) {
    await request.fill(REQUEST);
    await seeSentPreview(studio);
    const body = studio.getByRole('region', { name: 'Request body', exact: true });
    await expect.element(body).toBeVisible();
    const expected = JSON.parse(body.element().textContent ?? '');
    expect(expected.messages.filter(({ role }: { role: string }) => role === 'user')).toEqual([
      { role: 'user', content },
    ]);
    await studio.getByRole('button', { name: 'Close', exact: true }).click();
    await composer.getByRole('button', { name: action, exact: true }).click();
    if (action === 'Suggest from this request') {
      await readyCandidates(studio);
      expect(model.bodies[0].messages.filter(({ role }) => role === 'user')).toEqual(
        expected.messages.filter(({ role }: { role: string }) => role === 'user'),
      );
    } else {
      await expect
        .element(studio.getByRole('log', { name: 'Conversation' }))
        .toHaveTextContent(`${REQUEST}Rows received.`);
      expect(model.bodies[2]).toEqual(expected);
    }
  }
});

it('Fix with assistant on Publish fills and focuses the foot composer', async () => {
  await findDataKeys({ model: false });
  const model = stubFindDataModel([]);
  const studio = await renderStudio();
  await connectEndpoint(studio);
  await studio.getByRole('button', { name: 'Close the assistant', exact: true }).click();
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  const message = 'Alt text is automatic. Write one in Annotate.';
  const row = studio
    .getByRole('region', { name: 'Checks' })
    .getByRole('listitem')
    .filter({ hasText: message });
  await row.getByRole('button', { name: 'Fix with assistant', exact: true }).click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue(message);
  await expect.element(request).toHaveFocus();
  await request.fill('Keep this request');
  await row.getByRole('button', { name: 'Fix with assistant', exact: true }).click();
  await expect.element(request).toHaveValue('Keep this request');
  await studio.getByRole('button', { name: 'Use suggestion', exact: true }).click();
  await expect.element(request).toHaveValue(message);
  await expect.element(request).toHaveFocus();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Assistant' })
        .getByRole('button', { name: 'Suggest from this request', exact: true }),
    )
    .not.toBeInTheDocument();
  await singleRequest(studio, true, false);
  expect(model.bodies).toEqual([]);
});

it.each(['reply', 'plan'] as const)(
  'find-data %s uses the composer for multiline revisions and ignores IME Enter',
  async (mode) => {
    await findDataKeys();
    const reply = 'No matching data. Ask about states.';
    const model = stubFindDataModel([
      ...(mode === 'plan' ? proposalAnswers() : [() => modelText(reply)]),
      ...proposalAnswers(),
    ]);
    openData();
    const studio = await buildFindDataChart();
    await sendFindData(studio);
    const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
    if (mode === 'plan')
      await expect
        .element(panel.getByRole('button', { name: 'Use this data', exact: true }))
        .toBeEnabled();
    else {
      await expect
        .element(panel.getByRole('article', { name: 'Assistant reply' }))
        .toHaveTextContent(reply);
      await expect
        .element(panel.getByRole('button', { name: 'Ask differently', exact: true }))
        .toBeEnabled();
    }
    const request = panel.getByRole('textbox', { name: 'Request', exact: true });
    await expect
      .element(request)
      .toHaveAttribute(
        'placeholder',
        mode === 'plan' ? 'Change something' : 'Describe the data you need',
      );
    await request.fill('   ');
    await studio.userEvent.keyboard('{Enter}');
    await expect.element(panel.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
    await request.fill('Only 2025');
    await studio.userEvent.keyboard('{Shift>}{Enter}{/Shift}');
    await studio.userEvent.keyboard('Compare states');
    for (const composition of [{ isComposing: true }, { keyCode: 229 }]) {
      request.element().dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true,
          ...composition,
        }),
      );
    }
    await expect.element(request).toHaveValue('Only 2025\nCompare states');
    const previous = structuredClone(model.bodies.at(-1)?.messages);
    await studio.userEvent.keyboard('{Enter}');
    await expect.element(request).toHaveValue('');
    await expect
      .element(panel.getByRole('button', { name: 'Use this data', exact: true }))
      .toBeEnabled();
    expect(model.bodies[mode === 'plan' ? 3 : 1].messages).toEqual([
      ...(previous ?? []),
      { role: 'assistant', content: mode === 'plan' ? 'The data plan is ready.' : reply },
      { role: 'user', content: 'Only 2025\nCompare states' },
    ]);
    await expect.element(request).toHaveFocus();
    await singleRequest(studio, true, true);
  },
);

it('one canvas frame holds a borderless field and a compact row of named icon actions with tooltips', async () => {
  await findDataKeys({ model: false });
  stubFindDataModel([]);
  const studio = await renderStudio({ hash: '#/data' });
  await connectEndpoint(studio);
  const composer = studio.getByRole('region', { name: 'Assistant request' });
  const request = composer.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill(REQUEST);
  await assertComposerFrame(studio);
  await singleRequest(studio, true, false);
});

it('What is sent exposes row sharing, exact preview and Escape returns focus to its state-named trigger', async () => {
  await findDataKeys({ model: false });
  stubFindDataModel([]);
  const studio = await renderStudio({ hash: '#/data' });
  await connectEndpoint(studio);
  const composer = studio.getByRole('region', { name: 'Assistant request' });
  await expect.element(composer.getByRole('switch')).not.toBeInTheDocument();
  const options = await openSentOptions(studio);
  await expect
    .element(options)
    .toHaveTextContent(
      'Send routes your chart request directly to Custom endpoint.Send rows for this chartCurrent chart rows: off.Chart settings, field names, types, ranges and up to 50 category values per field can be sent even with rows off. Suggestions use the same row setting. Earlier replies and chart text may still contain values.Share images for this chartThe assistant can request PNG or SVG until you turn this off. Labels and values may be visible even with rows off.Share rows for public OpenData chartsOnly for new charts in this library on this device. Existing charts and images stay unchanged. People using this browser profile share this setting. In private browsing, this choice lasts until the private session ends.See exactly what is sent',
    );
  await options.getByText('Send rows for this chart', { exact: true }).click();
  await expect
    .element(options.getByRole('switch', { name: 'Send rows for this chart' }))
    .toBeChecked();
  await expect
    .element(options)
    .toHaveTextContent(
      'Send routes your chart request directly to Custom endpoint.Send rows for this chartRows are sent for this chart.Chart settings, field names, types, ranges and up to 50 category values per field can be sent even with rows off. Suggestions use the same row setting. Earlier replies and chart text may still contain values.Share images for this chartThe assistant can request PNG or SVG until you turn this off. Labels and values may be visible even with rows off.Share rows for public OpenData chartsOnly for new charts in this library on this device. Existing charts and images stay unchanged. People using this browser profile share this setting. In private browsing, this choice lasts until the private session ends.See exactly what is sent',
    );
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(options).not.toBeInTheDocument();
  await expect
    .element(
      composer.getByRole('button', { name: 'What is sent: Rows on for this chart', exact: true }),
    )
    .toHaveFocus();
  await seeSentPreview(studio);
  await expect
    .element(studio.getByRole('dialog', { name: 'What is sent to Custom endpoint', exact: true }))
    .toBeVisible();
});

it('the compact model trigger keeps its full accessible name and opens the unchanged model list', async () => {
  const { studio, trigger, name } = await listedModel();
  await expect.element(trigger).toHaveAccessibleName(`Model: ${name}`);
  await expect.element(trigger).toHaveTextContent(name);
  // The named control is narrower than its full label, and the selected name remains available.
  expect(trigger.element().clientWidth).toBeLessThan(300);
  expect(trigger.element().scrollWidth).toBe(trigger.element().clientWidth);
  await trigger.click();
  const list = studio.getByRole('listbox', { name: `Models Model: ${name}`, exact: true });
  await expect.element(list).toHaveTextContent(`Other${name}`);
  await list.getByRole('option', { name, exact: true }).click();
  await expect.element(list).not.toBeInTheDocument();
  await expect.element(trigger).toHaveAccessibleName(`Model: ${name}`);
  await expect
    .element(studio.getByRole('log', { name: 'Conversation' }).getByRole('article'))
    .not.toBeInTheDocument();
});

it('the header provider menu shows the key and cost, changes provider, cancels and forgets the key', async () => {
  await findDataKeys({ model: false });
  stubFindDataModel([replyWithCost]);
  const studio = await renderStudio();
  await connectEndpoint(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  const edge = studio.getByRole('separator', { name: 'Resize assistant' });
  await edge.element().focus();
  await studio.userEvent.keyboard('{Home}');
  await expect.element(edge).toHaveAttribute('aria-valuenow', '280');
  await request.fill('Show cost');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(panel.getByRole('log', { name: 'Conversation' }))
    .toHaveTextContent('Show costReady.');
  const meter = panel.getByRole('status', { name: 'Usage this session' });
  await expect.element(meter).toBeVisible();
  await document.fonts.ready;
  expect(meter.element().clientHeight).toBeLessThanOrEqual(
    Number.parseFloat(getComputedStyle(meter.element()).lineHeight),
  );
  await expect.element(meter).toHaveTextContent('8 tokens · $0.125');
  const trigger = panel.getByRole('button', { name: 'Provider, key and cost', exact: true });
  expect(
    Boolean(
      trigger
        .element()
        .compareDocumentPosition(panel.getByRole('textbox', { name: 'Request' }).element()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  ).toBe(true);
  const provider = await openProviderMenu(studio);
  await expect
    .element(provider)
    .toHaveTextContent(
      'Custom endpointCustom endpoint, this tab onlyUsage this session5 input · 3 output$0.125Change providerForget key',
    );
  await provider.getByRole('button', { name: 'Change provider', exact: true }).click();
  await expect
    .element(panel.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }))
    .toBeVisible();
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(panel.getByRole('textbox', { name: 'Request' })).toBeEnabled();
  await forgetProvider(studio);
  await expect
    .element(panel.getByRole('heading', { name: 'Connect again', exact: true }))
    .toBeVisible();
  await expect.element(trigger).not.toBeInTheDocument();
});

it('a plain chat offers no OpenData disconnect while an unrelated reply is running', async () => {
  await findDataKeys({ model: false });
  const response = Promise.withResolvers<Response>();
  stubFindDataModel([() => response.promise]);
  const studio = await renderStudio();
  await connectEndpoint(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('textbox', { name: 'Request', exact: true }).fill('Explain this chart');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(panel.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  const provider = await openProviderMenu(studio);
  await expect.element(provider.getByText('OpenData', { exact: true })).not.toBeInTheDocument();
  await expect
    .element(provider.getByRole('button', { name: 'Disconnect OpenData', exact: true }))
    .not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Escape}');
  response.resolve(modelText('The reply completed.'));
  await expect
    .element(panel.getByRole('log', { name: 'Conversation' }))
    .toHaveTextContent('Explain this chartThe reply completed.');
});
