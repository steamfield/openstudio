/** Verifies real scroll geometry and inspector links while the provider streams. */
import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { afterEach, expect, it, vi } from 'vitest';
import { openStore } from '../store/open-store';
import {
  buildFindDataChart,
  findDataKeys,
  modelText,
  QUESTION,
  sendFindData,
  stubFindDataModel,
} from '../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { renderStudio } from '../test/studio';
import { forgetKey } from './keys/vault';

const STOPPED = 'Stopped. The changes made before that are kept as one step you can undo.';
const encoder = new TextEncoder();
afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

function held() {
  let writer: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      writer = controller;
    },
  });
  return {
    response: () => new Response(stream, { headers: { 'content-type': 'text/event-stream' } }),
    text: (text: string) =>
      writer.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text }, finish_reason: null }] })}\n\n`,
        ),
      ),
    end: () => {
      writer.enqueue(
        encoder.encode(
          'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
        ),
      );
      writer.close();
    },
  };
}
async function connected(
  responses: (() => Response)[],
  project?: StudioProject,
  charts?: StudioProject[],
) {
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    const next = responses.shift();
    if (!next) throw new Error('No recorded provider response remains.');
    return next();
  });
  const studio = await renderStudio({ project, charts, viewport: { width: 1440, height: 900 } });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://localhost:11434/v1');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  return { ...studio, request, log: studio.getByRole('log') };
}

it('pins streaming text, preserves a scrolled-up reader, jumps instantly and re-pins on send', async () => {
  const live = held();
  const second = held();
  const studio = await connected([live.response, second.response]);
  await studio.request.fill('Long reply');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const log = studio.log.element();
  const gap = () => log.scrollHeight - log.scrollTop - log.clientHeight;
  let text = Array.from({ length: 60 }, (_, i) => `Line ${i}\n`).join('');
  live.text(text);
  await expect
    .element(studio.log.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent(`${text.replaceAll('\n', ' ').trim()}Thinking`);
  await expect.poll(gap).toBeLessThanOrEqual(1);
  await expect
    .element(studio.getByRole('button', { name: 'Jump to latest', exact: true }))
    .not.toBeInTheDocument();
  log.scrollTop -= 200;
  await expect
    .element(studio.getByRole('button', { name: 'Jump to latest', exact: true }))
    .toBeVisible();
  const escaped = log.scrollTop;
  live.text('More text\n'.repeat(20));
  text += 'More text\n'.repeat(20);
  await expect
    .element(studio.log.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent(`${text.replaceAll('\n', ' ').trim()}Thinking`);
  expect(log.scrollTop).toBe(escaped);
  await studio.getByRole('button', { name: 'Jump to latest', exact: true }).click();
  await expect.poll(gap).toBeLessThanOrEqual(1);
  live.text('Still pinned\n'.repeat(20));
  text += 'Still pinned\n'.repeat(20);
  await expect
    .element(studio.log.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent(`${text.replaceAll('\n', ' ').trim()}Thinking`);
  await expect.poll(gap).toBeLessThanOrEqual(1);
  await expect
    .element(studio.getByRole('button', { name: 'Jump to latest', exact: true }))
    .not.toBeInTheDocument();
  live.end();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  log.scrollTop -= 200;
  await expect
    .element(studio.getByRole('button', { name: 'Jump to latest', exact: true }))
    .toBeVisible();
  await studio.request.fill('Next request');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(gap).toBeLessThanOrEqual(1);
  await expect
    .element(studio.log.getByRole('article', { name: 'Your request' }).last())
    .toHaveTextContent('Next request');
  await expect
    .element(studio.getByRole('button', { name: 'Jump to latest', exact: true }))
    .not.toBeInTheDocument();
  second.end();
});

it('shows Working on the chart after a change without text and Stop keeps the change as an undoable reply', async () => {
  const live = held();
  const studio = await connected([
    () => sseResponse(title.exchanges[0].events.map(({ frame }) => frame)),
    live.response,
  ]);
  await studio.request.fill('Set a title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent('Set a titleSet the title to “Assistant title”Working on the chart');
  await expect
    .element(studio.getByRole('status', { name: 'Working on the chart', exact: true }))
    .toHaveTextContent('Working on the chart');
  await studio.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'Set a titleSet the title to “Assistant title”Stopped. The changes made before that are kept as one step you can undo.Undo',
    );
  await expect.element(studio.request).toHaveFocus();
  await studio.log.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(
      studio.getByRole('button', {
        name: 'Amazon pulls away from its peers, document menu',
        exact: true,
      }),
    )
    .toBeVisible();
});

it('change links open Annotate and reveal Refine sections, and undo clears the mark', async () => {
  const axisCall = title.exchanges[0].events.map(({ frame }) => {
    if (!frame.startsWith('data: {')) return frame;
    const chunk = JSON.parse(frame.slice(6));
    const call = chunk.choices?.[0]?.delta?.tool_calls?.[0];
    if (call) {
      call.function.name = 'axis_setTitle';
      call.function.arguments = JSON.stringify({ axis: 'y', title: 'Income' });
    }
    return `data: ${JSON.stringify(chunk)}\n\n`;
  });
  const studio = await connected([
    ...title.exchanges.map(
      (exchange) => () => sseResponse(exchange.events.map(({ frame }) => frame)),
    ),
    () => sseResponse(axisCall),
    () => sseResponse(title.exchanges[1].events.map(({ frame }) => frame)),
  ]);
  await studio.request.fill('Set a title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await studio.log
    .getByRole('button', { name: 'Set the title to “Assistant title”', exact: true })
    .click();
  await expect
    .element(studio.getByRole('tab', { name: 'Annotate', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(studio.getByRole('textbox', { name: 'Title', exact: true }))
    .toHaveValue('Assistant title');
  await studio.request.fill('Name the axis');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log.getByRole('list', { name: 'What changed', exact: true }).last())
    .toHaveTextContent('Set the vertical axis title to “Income”');
  await studio.log
    .getByRole('button', { name: 'Set the vertical axis title to “Income”', exact: true })
    .click();
  await expect
    .element(studio.getByRole('tab', { name: 'Refine', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(
      studio
        .getByRole('heading', { name: 'Vertical axis Clear the mark', exact: true })
        .getByRole('button', { name: 'Clear the mark', exact: true }),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Clear the mark', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: /^Vertical axis/ }))
    .toHaveAttribute('aria-expanded', 'true');
  await expect
    .element(
      studio
        .getByRole('heading', { name: /^Horizontal axis/ })
        .getByRole('button', { name: 'Clear the mark' }),
    )
    .not.toBeInTheDocument();
  await expect
    .element(
      studio.log.getByRole('button', {
        name: 'Set the vertical axis title to “Income”',
        exact: true,
      }),
    )
    .toHaveAttribute('aria-current', 'true');
  await expect
    .poll(
      () =>
        getComputedStyle(
          studio.log
            .getByRole('button', { name: 'Set the vertical axis title to “Income”', exact: true })
            .element(),
        ).fontWeight,
    )
    .toBe('600');
  await studio.getByRole('button', { name: /^Vertical axis/ }).click();
  await studio.log
    .getByRole('button', { name: 'Set the vertical axis title to “Income”', exact: true })
    .click();
  await expect
    .element(studio.getByRole('button', { name: /^Vertical axis/ }))
    .toHaveAttribute('aria-expanded', 'true');
  await studio.log.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Clear the mark', exact: true }))
    .not.toBeInTheDocument();
});

for (const composition of [
  { isComposing: true, keyCode: 13 },
  { isComposing: false, keyCode: 229 },
]) {
  it(`IME Enter (${composition.keyCode}) keeps the draft without sending`, async () => {
    const studio = await connected([]);
    await studio.request.fill('日本語');
    studio.request.element().dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
        ...composition,
      }),
    );
    await studio.userEvent.keyboard('の');
    await expect.element(studio.request).toHaveValue('日本語の');
    await expect
      .element(studio.log.getByRole('article', { name: 'Your request' }))
      .not.toBeInTheDocument();
    await expect.poll(() => studio.log.element().textContent).toBe('');
  });
}

it('a manual inspector edit stops a reply without taking focus out of that field', async () => {
  const live = held();
  const studio = await connected([live.response]);
  await studio.request.fill('Wait');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  const titleField = studio.getByRole('textbox', { name: 'Title', exact: true });
  await titleField.fill('Manual title');
  await expect.element(studio.log).toHaveTextContent(`Wait${STOPPED}`);
  await expect.element(titleField).toHaveFocus();
});

for (const change of [
  {
    name: 'Line style',
    operation: 'lines_setSeriesStyle',
    input: { ref: 'series:Apple', lineStyle: 'dashed' },
    label: 'Dash the Apple line',
    section: 'Lines',
  },
  {
    name: 'Sorting',
    operation: 'sorting_setOrder',
    input: { axis: 'x', by: 'name', descending: true },
    label: 'Sort the columns by name, Z to A',
    section: 'Sorting',
  },
]) {
  it(`${change.name} changes mark only their declared section`, async () => {
    const frames = title.exchanges[0].events.map(({ frame }) => {
      if (!frame.startsWith('data: {')) return frame;
      const chunk = JSON.parse(frame.slice(6));
      const call = chunk.choices?.[0]?.delta?.tool_calls?.[0];
      if (call) {
        call.function.name = change.operation;
        call.function.arguments = JSON.stringify(change.input);
      }
      return `data: ${JSON.stringify(chunk)}\n\n`;
    });
    const studio = await connected(
      [
        () => sseResponse(frames),
        () => sseResponse(title.exchanges[1].events.map(({ frame }) => frame)),
      ],
      change.name === 'Sorting' ? refineProject('column') : undefined,
    );
    await studio.request.fill(change.name);
    await studio.getByRole('button', { name: 'Send', exact: true }).click();
    const changes = studio.log.getByRole('list', { name: 'What changed', exact: true });
    await expect.element(changes).toHaveTextContent(change.label);
    await changes.getByRole('button', { name: change.label, exact: true }).click();
    await expect
      .element(studio.getByRole('button', { name: 'Clear the mark', exact: true }))
      .toBeVisible();
    await expect
      .element(
        studio
          .getByRole('heading', { name: `${change.section} Clear the mark`, exact: true })
          .getByRole('button', { name: 'Clear the mark', exact: true }),
      )
      .toBeVisible();
    await expect
      .element(changes.getByRole('button', { name: change.label, exact: true }))
      .toHaveAttribute('aria-current', 'true');
  });
}

/** One finished turn that calls a single tool. */
function toolTurn(id: string, name: string, args: unknown) {
  const call = {
    choices: [
      {
        index: 0,
        delta: {
          tool_calls: [
            { index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } },
          ],
        },
        finish_reason: null,
      },
    ],
  };
  return () =>
    sseResponse([
      `data: ${JSON.stringify(call)}\n\n`,
      'data: {"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}\n\ndata: [DONE]\n\n',
    ]);
}

it('names what the reply is doing between turns, from a data query to a retry', async () => {
  const afterQuery = held();
  const afterRefusal = held();
  const studio = await connected([
    toolTurn('q', 'compute_rows', {
      transforms: [{ aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }], groupby: [] }],
    }),
    afterQuery.response,
    toolTurn('t', 'text_set', { key: 'headline', text: 'x' }),
    afterRefusal.response,
  ]);
  await studio.request.fill('Title it with the total');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const status = studio.log.getByRole('status');
  await expect.element(status).toHaveAccessibleName('Checking the data');
  await expect.element(status).toHaveTextContent('Checking the data');
  await expect.element(studio.request).toHaveFocus();
  afterQuery.end();
  // That reply ends; the next request's first turn makes a refused call.
  await studio.request.fill('Second');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(status).toHaveAccessibleName('Retrying');
  afterRefusal.end();
  await expect.element(status).not.toBeInTheDocument();
});

it('fades in entries added during the session and shows a chart’s restored entries at once', async () => {
  const earlier = structuredClone(revenueSpec);
  earlier.chrome = { ...earlier.chrome, title: 'Earlier chart' };
  const studio = await connected(
    [() => sseResponse(title.exchanges[0].events.map(({ frame }) => frame))],
    undefined,
    [newProject(earlier)],
  );
  await studio.request.fill('Set a title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const request = studio.log.getByRole('article', { name: 'Your request' });
  await expect.element(request).toHaveTextContent('Set a title');
  expect(getComputedStyle(request.element()).animationName).toBe('fade-in');

  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const { store } = await openStore();
  const chart = (await store.list()).find((meta) => meta.title === 'Earlier chart');
  if (!chart) throw new Error('Expected the seeded chart.');
  await store.putAssistant(chart.id, {
    sendRows: false,
    transcript: {
      entries: [
        { role: 'you', id: 'earlier-request', text: 'Earlier request' },
        {
          role: 'assistant',
          id: 'earlier-reply',
          text: 'Earlier reply',
          changes: [],
          status: 'done',
        },
      ],
    },
  });
  await studio.getByRole('link', { name: 'Earlier chart', exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(studio.getByRole('log')).toHaveTextContent('Earlier requestEarlier reply');
  expect(getComputedStyle(request.element()).animationName).toBe('none');
});

it('keeps markdown characters literal in the author request', async () => {
  const live = held();
  const studio = await connected([live.response]);
  await studio.request.fill('Keep **stars** and `code`');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const request = studio.log.getByRole('article', { name: 'Your request', exact: true });
  await expect.poll(() => request.element().textContent).toBe('Keep **stars** and `code`');
  await expect.element(request.getByRole('strong')).not.toBeInTheDocument();
  await expect.element(request.getByRole('code')).not.toBeInTheDocument();
  live.end();
});

it('renders two growing markdown texts on the same running reply', async () => {
  const live = held();
  const studio = await connected([live.response]);
  await studio.request.fill('Explain the chart');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const answer = studio.log.getByRole('article', { name: 'Assistant reply', exact: true });
  live.text('A **bold');
  await expect.poll(() => answer.element().textContent).toBe('A **boldThinking');
  await expect.element(answer.getByRole('strong')).not.toBeInTheDocument();
  live.text(' reply** with `value`.');
  await expect.poll(() => answer.element().textContent).toBe('A bold reply with value.Thinking');
  await expect.element(answer.getByRole('strong')).toHaveTextContent('bold reply');
  await expect.element(answer.getByRole('code')).toHaveTextContent('value');
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'true');
  live.end();
  await expect.poll(() => answer.element().textContent).toBe('A bold reply with value.');
});

it('wraps long change labels and unbroken replies without sideways conversation scroll', async () => {
  const longTitle = 'A long chart title about revenue growth across companies and years. '
    .repeat(5)
    .trim();
  const longReply = 'x'.repeat(20_000);
  const live = held();
  const studio = await connected([
    toolTurn('long-title', 'text_set', { key: 'title', text: longTitle }),
    live.response,
  ]);
  await studio.request.fill('Set a long title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const changes = studio.log.getByRole('list', { name: 'What changed', exact: true });
  const label = `Set the title to “${longTitle}”`;
  await expect.element(changes).toHaveTextContent(label);
  const button = changes.getByRole('button', { name: label, exact: true });
  expect(button.element().getBoundingClientRect().height).toBeGreaterThan(28);
  expect(getComputedStyle(button.element()).textAlign).toBe('left');
  expect(studio.log.element().scrollWidth).toBe(studio.log.element().clientWidth);
  live.text(longReply);
  const answer = studio.log.getByRole('article', { name: 'Assistant reply', exact: true });
  await expect
    .poll(() => answer.element().textContent)
    .toBe(`${longReply}${label}Working on the chart`);
  expect(studio.log.element().scrollWidth).toBe(studio.log.element().clientWidth);
  live.end();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await button.click();
  await expect.element(button).toHaveAttribute('aria-current', 'true');
  await expect
    .element(studio.getByRole('textbox', { name: 'Title', exact: true }))
    .toHaveValue(longTitle);
});

it('renders the find-data reply as markdown through the real data session', async () => {
  await findDataKeys();
  const model = stubFindDataModel([
    () => modelText('Use **rent** data.\n\n- State\n- Year\n\nColor: `#FFF`.'),
  ]);
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]) });
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
  expect(model.bodies).toEqual([]);
  await panel.getByRole('button', { name: 'Model: test-model', exact: true }).click();
  await studio
    .getByRole('dialog', { name: 'Model', exact: true })
    .getByRole('textbox', { name: 'Model', exact: true })
    .fill('markdown-model');
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(panel.getByRole('button', { name: 'Model: markdown-model', exact: true }))
    .toHaveTextContent('markdown-model');
  expect(model.bodies).toEqual([]);
  await sendFindData(studio);
  await expect
    .element(panel.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveAttribute('placeholder', 'Describe the data you need');
  await expect
    .element(panel.getByRole('button', { name: 'Ask differently', exact: true }))
    .toBeEnabled();
  const answer = panel.getByRole('article', { name: 'Assistant reply', exact: true });
  expect(answer.element().textContent?.replace(/\s+/g, ' ').trim()).toBe(
    'Use rent data. State Year Color: #FFF.',
  );
  expect(answer.getByRole('strong').element().textContent).toBe('rent');
  expect(
    answer
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['State', 'Year']);
  expect(answer.getByRole('code').element().textContent).toBe('#FFF');
});
