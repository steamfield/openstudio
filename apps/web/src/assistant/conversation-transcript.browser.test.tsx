/** Exercises the conversation transcript: pinned scrolling, streaming text, markdown, fade-in, wrapping and the find-data reply. */

import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { afterEach, expect, it, vi } from 'vitest';
import { openStore } from '../store/open-store';
import { buildFindDataChart, findDataKeys, QUESTION, sendFindData } from '../test/find-data';
import { modelText, stubFindDataModel } from '../test/network/custom-model';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { connected, held } from './conversation.test-support';
import { forgetKey } from './keys/vault';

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
