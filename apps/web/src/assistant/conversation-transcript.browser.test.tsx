/** Exercises the conversation transcript: pinned scrolling, streaming text, markdown, fade-in, wrapping and the find-data reply. */

import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { queryOrigin } from '@openstudio/core/opendata/query-origin';
import { openDB } from 'idb';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { LIBRARY_DB, openStore } from '../store/open-store';
import { assistantChart } from '../test/assistant-projects';
import { buildFindDataChart, findDataKeys, QUESTION, sendFindData } from '../test/find-data';
import { modelText, stubCustomModel, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { delta, STOP_FRAME } from './assistant-panel.test-support';
import { connectedSession, liveEditorDeps } from './assistant-session.test-support';
import { connected, held } from './conversation.test-support';
import { forgetKey } from './keys/vault';

/** One finished turn that calls a single tool. */
function toolTurn(id: string, name: string, args: unknown, text = '') {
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
      ...(text ? [delta(text)] : []),
      `data: ${JSON.stringify(call)}\n\n`,
      'data: {"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}\n\ndata: [DONE]\n\n',
    ]);
}

afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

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
    .toHaveTextContent(`${text.replaceAll('\n', ' ').trim()}Writing a reply`);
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
    .toHaveTextContent(`${text.replaceAll('\n', ' ').trim()}Writing a reply`);
  expect(log.scrollTop).toBe(escaped);
  await studio.getByRole('button', { name: 'Jump to latest', exact: true }).click();
  await expect.poll(gap).toBeLessThanOrEqual(1);
  live.text('Still pinned\n'.repeat(20));
  text += 'Still pinned\n'.repeat(20);
  await expect
    .element(studio.log.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent(`${text.replaceAll('\n', ' ').trim()}Writing a reply`);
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
  const earlier = assistantChart({ title: 'Earlier chart' });
  const studio = await connected(
    [() => sseResponse(title.exchanges[0].events.map(({ frame }) => frame))],
    undefined,
    [earlier],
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

it('says a saved conversation could not be read, and a new one replaces it', async () => {
  const damaged = assistantChart({ title: 'Damaged conversation' });
  const studio = await connected([() => modelText('A fresh start.')], undefined, [damaged]);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect
    .element(studio.getByRole('link', { name: 'Damaged conversation', exact: true }))
    .toBeVisible();
  const db = await openDB(LIBRARY_DB);
  onTestFinished(() => db.close());
  const { store } = await openStore();
  const meta = (await store.list()).find(({ title }) => title === 'Damaged conversation');
  if (!meta) throw new Error('Expected the seeded chart.');
  const record = await db.get('bodies', meta.id);
  await db.put('bodies', { ...record, assistant: { sendRows: 'damaged' } });

  const chart = studio.getByRole('link', { name: 'Damaged conversation', exact: true });
  await chart.click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const notice = panel.getByText('The saved conversation could not be read.', { exact: true });
  await expect.element(notice).toBeVisible();
  await expect
    .element(panel.getByText('You can start a new one, which replaces it.', { exact: true }))
    .toBeVisible();
  await studio.request.fill('Start over');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.log).toHaveTextContent('Start overA fresh start.');
  await expect.element(notice).not.toBeInTheDocument();

  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await chart.click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(studio.log).toHaveTextContent('Start overA fresh start.');
  await expect.element(notice).not.toBeInTheDocument();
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
  await expect.poll(() => answer.element().textContent).toBe('A **boldWriting a reply');
  await expect.element(answer.getByRole('strong')).not.toBeInTheDocument();
  live.text(' reply** with `value`.');
  await expect
    .poll(() => answer.element().textContent)
    .toBe('A bold reply with value.Writing a reply');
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
    .toBe(`${longReply}${label}Writing a replyRound 2`);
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

it('separates visible rounds across a tool-only turn and preserves a character split across deltas', async () => {
  const studio = await connected([
    toolTurn('t', 'text_set', { key: 'title', text: 'Revenue' }, 'First.'),
    toolTurn('s', 'text_set', { key: 'subtitle', text: 'Annual sales' }),
    () => sseResponse([delta(''), delta('Now \ud835'), delta('\udc00 is ready.'), STOP_FRAME]),
  ]);
  await studio.request.fill('Title and description');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.log.getByText('Now 𝐀 is ready.', { exact: true })).toBeVisible();
  await expect.element(studio.request).toHaveFocus();
  await expect.element(studio.log).toHaveAttribute('aria-live', 'polite');
  await expect.element(studio.log.getByRole('status')).not.toBeInTheDocument();
  const { store } = await openStore();
  const [chart] = await store.list();
  await expect
    .poll(async () => (await store.get(chart.id))?.assistant?.transcript.entries.at(-1)?.text)
    .toBe('First.\n\nNow 𝐀 is ready.');
});

it('a model refusal keeps the exact provider message inside Details', async () => {
  const studio = await connected([
    () =>
      sseResponse([
        'data: {"choices":[{"index":0,"delta":{"refusal":"Cannot run colors_setHighlight."},"finish_reason":"content_filter"}]}\n\ndata: [DONE]\n\n',
      ]),
  ]);
  await studio.request.fill('Highlight a bar');
  await studio.userEvent.keyboard('{Enter}');
  const details = studio.log.getByRole('button', { name: 'Details' });
  await expect.element(details).toHaveAttribute('aria-expanded', 'false');
  const exact = studio.log.getByText('Cannot run colors_setHighlight.', { exact: true });
  await expect.element(exact).not.toBeVisible();
  await details.click();
  await expect.element(exact).toBeVisible();
});

it('the host OpenData handoff and its replacement stay separate from model prose', async () => {
  const origin = queryOrigin(
    { sql: 'SELECT * FROM "hud/fair-market-rents" WHERE year >= ?', params: [2023] },
    0,
  );
  if (!origin.ok) throw new Error(origin.reason);
  const harness = liveEditorDeps({ ...assistantChart(), dataOrigin: origin.origin });
  stubCustomModel([
    toolTurn('q', 'revise_opendata', { question: 'Add 2022' }, 'I need an earlier year.'),
  ]);
  const session = await connectedSession(harness);
  session.send('Extend the table.');
  await expect.poll(() => session.view().findData?.needs).toBe('opendata');
  const text = () => session.view().transcript.entries.at(-1)?.text;
  expect(text()).toBe('I need an earlier year.\n\nI’ll check OpenData for a revised table.');
  session.cancelDataRevision();
  expect(text()).toBe('I need an earlier year.\n\nThe OpenData result was discarded.');
});
