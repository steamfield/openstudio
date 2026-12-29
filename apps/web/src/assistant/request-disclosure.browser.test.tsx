/** Compares the author's preview and clipboard with requests captured at the network boundary. */
import { afterEach, beforeAll, expect, it } from 'vitest';
import {
  connectEndpoint,
  openSentOptions,
  seeSentPreview,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import {
  buildFindDataChart,
  findDataKeys,
  OD_KEY,
  proposalAnswers,
  QUESTION,
  RESULT,
  sendFindData,
} from '../test/find-data';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { textFrames } from '../test/organization-assistant';
import { renderStudio } from '../test/studio';
import { panel } from './assistant-panel.test-support';
import { openDataNetwork } from './find-data-panel.test-support';
import { forgetKey } from './keys/vault';
import { CHAT, open, setup, traffic } from './organization.test-support';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
afterEach(async () => {
  await forgetKey('custom');
});

type Studio = Awaited<ReturnType<typeof renderStudio>>;

async function copyPreview(studio: Studio) {
  const body = studio.getByRole('region', { name: 'Request body', exact: true });
  await expect.element(body).toBeVisible();
  await studio.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect.element(studio.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  const copied = await navigator.clipboard.readText();
  expect(copied).toBe(body.element().textContent);
  expect(copied).not.toContain(OD_KEY);
  expect(copied).not.toContain('model-test-key');
  await studio.getByRole('button', { name: 'Close', exact: true }).click();
  return JSON.parse(copied);
}

it('copies the first data request and then its follow-up with the earlier public preview', async () => {
  await findDataKeys();
  const { bodies } = stubFindDataModel([...proposalAnswers(), () => modelText('Done.')]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue(QUESTION);
  await seeSentPreview(studio);
  const first = await copyPreview(studio);
  await sendFindData(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Use this data', exact: true }))
    .toBeEnabled();
  expect(first).toEqual(bodies[0]);
  const { columns, types, rows, truncated, warnings } = RESULT;
  expect(bodies[1].messages.filter((m) => m.role === 'tool')).toEqual([
    {
      role: 'tool',
      tool_call_id: 'call-0',
      content: JSON.stringify({ columns, types, rows, truncated, warnings }),
    },
  ]);
  await request.fill('Only Iowa');
  await seeSentPreview(studio);
  await expect
    .element(
      studio.getByText(
        'Your follow-up and earlier turns of this review, including any public query previews.',
        { exact: true },
      ),
    )
    .toBeVisible();
  const followUp = await copyPreview(studio);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => bodies.slice(3)).toEqual([followUp]);
});

it('keeps the data card, popover and dialog consistent before the question is written', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue(QUESTION);
  await request.fill('');
  const summary =
    'Find data sends your question, dataset facts, column names and types directly to Custom endpoint. OpenData may receive searches and SQL. The model may then see metadata, up to 5 samples per column and up to 50 public preview rows.';
  await expect.element(studio.getByText(summary, { exact: true })).toBeVisible();
  const popover = await openSentOptions(studio);
  await expect.element(popover.getByText(summary, { exact: true })).toBeVisible();
  await popover.getByRole('button', { name: 'See exactly what is sent' }).click();
  const dialog = studio.getByRole('dialog', { name: 'What is sent to Custom endpoint' });
  await expect.element(dialog.getByText(summary, { exact: true })).toBeVisible();
  await expect
    .element(dialog.getByRole('region', { name: 'Request body' }))
    .not.toBeInTheDocument();
  expect(model.bodies).toEqual([]);
});

it('previews a chart edit while a completed data review is hidden', async () => {
  await findDataKeys();
  const { bodies } = stubFindDataModel([...proposalAnswers(), () => modelText('Done.')]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Use this data', exact: true }))
    .toBeEnabled();
  await studio.getByRole('button', { name: 'Back to chat' }).click();
  await studio.getByRole('textbox', { name: 'Request', exact: true }).fill('Title this chart');
  await seeSentPreview(studio);
  await expect
    .element(
      studio.getByText('Send routes your chart request directly to Custom endpoint.', {
        exact: true,
      }),
    )
    .toBeVisible();
  const expected = await copyPreview(studio);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => bodies.slice(3)).toEqual([expected]);
});

it('compares Send with Suggest charts and copies the selected candidate request', async () => {
  const { bodies } = stubFindDataModel([() => modelText('Done.')]);
  const studio = await renderStudio({ hash: '#/data' });
  await connectEndpoint(studio);
  await studio
    .getByRole('textbox', { name: 'Request', exact: true })
    .fill('Compare these companies');
  const options = await openSentOptions(studio);
  await options.getByText('Send rows for this chart', { exact: true }).click();
  await options.getByRole('button', { name: 'See exactly what is sent' }).click();
  const actions = studio.getByRole('radiogroup', { name: 'Preview action' });
  await expect.element(actions.getByRole('radio', { name: 'Send', exact: true })).toBeChecked();
  await actions.getByText('Suggest from this request', { exact: true }).click();
  await expect
    .element(
      studio.getByText(
        'Chart building tools and calculations. No prior messages or chart images.',
        { exact: true },
      ),
    )
    .toBeVisible();
  const expected = await copyPreview(studio);
  await studio
    .getByRole('region', { name: 'Assistant request' })
    .getByRole('button', { name: 'Suggest from this request' })
    .click();
  await expect.poll(() => bodies).toEqual([expected]);
});

it('copies only the first workspace POST, without the session token or headers', async () => {
  const { server, studio } = await setup();
  const requests = traffic();
  await server.provider.queue(CHAT, { frames: textFrames('Done.', 1, 1) });
  await open(studio);
  await studio.getByRole('textbox', { name: 'Request', exact: true }).fill('Explain sales');
  await seeSentPreview(studio);
  const expected = await copyPreview(studio);
  expect(JSON.stringify(expected)).not.toContain(server.token);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .poll(() => requests.filter((r) => r.path.endsWith('/assistant/turn')).map((r) => r.body))
    .toEqual([expected]);
  await expect.element(studio.getByRole('log')).toHaveAttribute('aria-busy', 'false');
});

it('keeps a one-time retry separate from the next Send preview', async () => {
  const call = { name: 'compute_rows', input: { transforms: [] } };
  const studio = await panel([
    () => modelTools([call, call]),
    () => modelText('Shared once.'),
    () => modelText('Done.'),
  ]);
  const send = studio.getByRole('button', { name: 'Send', exact: true });
  await studio.request.fill('List each company');
  await send.click();
  const once = studio.getByRole('button', { name: 'Share once and retry' });
  await expect.element(once).toBeEnabled();
  await studio.request.fill('Describe the chart');
  await seeSentPreview(studio);
  await expect
    .element(
      studio.getByText(
        'Share once and retry shares rows for that reply and its tool calls only. Later messages and chart text may contain values from the reply.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await studio.getByRole('button', { name: 'Close', exact: true }).click();
  await once.click();
  await expect.element(studio.getByText('Shared once.', { exact: true })).toBeVisible();
  await seeSentPreview(studio);
  const expected = await copyPreview(studio);
  const retry = studio.bodies[1] as { messages: { content: string }[] };
  expect(retry.messages.at(-1)?.content).toContain('"rows":{"');
  expect(
    expected.messages.map(({ content }: { content: string }) => content).join(''),
  ).not.toContain('"rows":{"');
  await send.click();
  await expect.poll(() => studio.bodies.slice(2)).toEqual([expected]);
});

it('explains the data operation during provider setup without offering an invented body', async () => {
  await findDataKeys({ model: false });
  stubFindDataModel([]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const steps = studio.getByRole('region', { name: 'Find data steps' });
  await expect
    .element(
      steps.getByText(
        'Find data sends your question, dataset facts, column names and types directly to the provider you connect. OpenData may receive searches and SQL. The model may then see metadata, up to 5 samples per column and up to 50 public preview rows.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await seeSentPreview(studio);
  const dialog = studio.getByRole('dialog', { name: 'What is sent', exact: true });
  await expect
    .element(dialog.getByText('Connect a provider to see the request body.', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      dialog.getByText('Your question, chosen dataset facts, column names and types.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(dialog.getByRole('button', { name: 'Copy' })).not.toBeInTheDocument();
});
