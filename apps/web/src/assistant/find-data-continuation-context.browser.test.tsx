/** Checks which accepted instructions reach a later chart request and its exact preview. */
import { beforeAll, expect, it } from 'vitest';
import { openStore } from '../store/open-store';
import { seeSentPreview, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import {
  buildFindDataChart,
  findDataKeys,
  proposalAnswers,
  renderFindDataSession,
} from '../test/find-data';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { openedChartId } from '../test/opened-chart-id';
import { sentBody } from './assistant-session.test-support';
import { openDataNetwork } from './find-data-panel.test-support';
import { planReady } from './find-data-session.test-support';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

const brief = 'Find rents by state and title the chart “Rent across states”.';
const followUp = 'Now apply the exact title I requested in my last message.';
const reference = `This earlier request is unfinished. Use it only if the author refers to it.\n“${brief}”`;
const reply = () => modelText('Ready.');

it('includes the unfinished title when the author replaces the prefill with a reference to it', async () => {
  await findDataKeys();
  const { bodies } = stubFindDataModel([...proposalAnswers(), reply]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  await request.fill(brief);
  await button('Send').click();
  await button('Use this data').click();
  await expect.element(request).toHaveValue(brief);
  await request.fill(followUp);
  await seeSentPreview(studio);
  const preview = JSON.parse(
    studio.getByRole('region', { name: 'Request body' }).element().textContent ?? '',
  );
  await button('Close').click();
  await button('Send').click();
  await expect.element(studio.getByText('Ready.', { exact: true })).toBeVisible();
  expect(bodies[3]).toEqual(preview);
  await expect
    .element(studio.getByRole('log').getByText('Earlier messages weren’t sent.', { exact: true }))
    .toBeVisible();
  expect(bodies[3].messages.at(-1)?.content).toContain(
    `${reference}\n\nAuthor request:\n${followUp}`,
  );
  expect(bodies[3].tools.map((tool) => tool.function.name)).not.toContain('revise_opendata');
});

it('keeps the note request when the assistant finishes only the title', async () => {
  await findDataKeys();
  stubFindDataModel([
    ...proposalAnswers(),
    () => modelTools([{ name: 'text_set', input: { key: 'title', text: 'Rents' } }]),
    () => modelText('Shortened.'),
    () =>
      modelTools([
        { name: 'text_set', input: { key: 'title', text: 'Rent' } },
        { name: 'text_set', input: { key: 'footer', text: 'Rents changed across states.' } },
      ]),
    () => modelText('Added the note and shortened the title.'),
  ]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  const words = 'Add a note about the 2023 change and shorten the title';
  await request.fill(words);
  await button('Send').click();
  await button('Use this data').click();
  await expect.element(request).toHaveValue(words);
  await button('Send').click();
  await expect.element(button('Rents, document menu')).toBeVisible();
  await expect.element(studio.getByText('Shortened.', { exact: true })).toBeVisible();
  await button('Use saved request').click();
  await expect.element(request).toHaveValue(words);
  const { store } = await openStore();
  await expect
    .poll(async () => (await store.getAssistant(openedChartId()))?.continuation?.brief)
    .toEqual([words]);
  await button('Send').click();
  await expect
    .element(studio.getByText('Added the note and shortened the title.', { exact: true }))
    .toBeVisible();
  await expect.element(button('Rent, document menu')).toBeVisible();
  await expect.element(studio.getByRole('region', { name: 'Next step' })).not.toBeInTheDocument();
  await expect
    .poll(async () => (await store.getAssistant(openedChartId()))?.continuation)
    .toBeUndefined();
});

async function accepted() {
  await findDataKeys();
  const { bodies } = stubFindDataModel([...proposalAnswers(), reply, reply]);
  openDataNetwork();
  const studio = await renderFindDataSession();
  const { session, editor } = studio.read();
  await expect.poll(() => session.view().findData?.needs).toBe('send');
  session.sendFindData(brief);
  await planReady(studio);
  expect(await session.useProposal()).toBe(true);
  await expect.poll(() => studio.read().view.receipt?.request.brief).toEqual([brief]);
  return { session, editor, bodies, studio };
}

it('includes the unsent request in ordinary chat only until Clear, including in history', async () => {
  const { session, bodies } = await accepted();
  const preview = sentBody(session.preview(followUp));
  session.send(followUp);
  await expect.poll(() => session.view().running).toBe(false);
  expect(bodies[3]).toEqual(preview);
  expect(bodies[3].messages.at(-1)?.content).toContain(
    `${reference}\n\nAuthor request:\n${followUp}`,
  );
  session.clearContinuation();
  const next = sentBody(session.preview('What changed?'));
  session.send('What changed?');
  await expect.poll(() => session.view().running).toBe(false);
  expect(bodies[4]).toEqual(next);
  expect(JSON.stringify(bodies[4].messages)).not.toContain(brief);
});

it.each(['withdrawn', 'sent', 'different endpoint'])(
  'omits the saved context for a %s request',
  async (change) => {
    const { session, editor, bodies, studio } = await accepted();
    expect(session.preview(followUp).body).toContain(brief);
    if (change === 'withdrawn') {
      editor.undo();
      await expect.poll(() => session.view().receipt?.status).toBe('withdrawn');
    } else if (change === 'sent') {
      session.send(brief, { continuation: { rows: 9, columns: 2 } });
      await expect.poll(() => session.view().running).toBe(false);
      expect(session.view().receipt?.sent).toBe(true);
      expect(String(bodies[3].messages.at(-1)?.content).split(brief)).toHaveLength(2);
    } else {
      await session.connect({
        provider: 'custom',
        model: 'test-model',
        baseUrl: 'http://assistant.test/other/v1',
        remember: false,
      });
      await expect
        .poll(() => studio.read().view.connection)
        .toMatchObject({ state: 'connected', key: { baseUrl: 'http://assistant.test/other/v1' } });
    }
    const preview = sentBody(session.preview(followUp));
    session.send(followUp);
    await expect.poll(() => session.view().running).toBe(false);
    expect(session.view().transcript.entries.at(-1)).toMatchObject({
      role: 'assistant',
      status: 'done',
      text: 'Ready.',
    });
    const body = bodies.at(-1);
    expect(body).toEqual(preview);
    expect(body?.messages.at(-1)?.content).not.toContain(brief);
    expect(body?.messages.at(-1)?.content).toContain(`Author request:\n${followUp}`);
  },
);
