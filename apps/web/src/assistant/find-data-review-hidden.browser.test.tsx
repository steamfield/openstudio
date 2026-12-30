/** Exercises a data review while chat, navigation and the editor are active. */
import { pendingTableProject } from '@openstudio/core/new-chart';
import { beforeAll, expect, it, onTestFinished } from 'vitest';
import { editorOver } from '../charts/geography-editor.test-support';
import { openSessionOwner } from '../opendata/pending-owner';
import { openStore } from '../store/open-store';
import { closePanel, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import {
  buildFindDataChart,
  FIND_REQUEST,
  findDataKeys,
  proposalAnswers,
  proposedData,
  RESULT,
  renderFindDataSession,
  sendFindData,
  sendSessionFindData,
} from '../test/find-data';
import { accountsServer } from '../test/local-server';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData, untilAborted } from '../test/opendata';
import { enableAssistant, textFrames } from '../test/organization-assistant';
import { createAssistantSession } from './assistant-session';
import { openDataNetwork } from './find-data-panel.test-support';
import { planReady, queryNetwork } from './find-data-session.test-support';
import { createOrganizationTransport } from './organization';
import { CHAT, policy } from './organization.test-support';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

async function firstReview() {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  const network = openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  await expect.element(button('Use this data')).toBeEnabled();
  const sent = () => structuredClone([model.bodies, network.requests]);
  return { studio, button, sent };
}

it('Back keeps separate drafts through close and reopen without repeating the search', async () => {
  const { studio, button, sent } = await firstReview();
  const before = sent();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill('Only show 2024');
  await expect.element(button('Use this data')).toBeDisabled();
  await button('Back to chat').click();
  await expect.element(button('Review result')).toHaveFocus();
  await expect.element(request).toHaveValue('');
  await request.fill('Explain the chart');
  await closePanel(studio);
  await button('Assistant').click();
  await expect.element(studio.getByText('9 rows · 2 columns', { exact: true })).toBeVisible();
  await button('Review result').click();
  await expect.element(studio.getByRole('heading', { name: 'Rent by state' })).toHaveFocus();
  await expect.element(request).toHaveValue('Only show 2024');
  await button('Use reviewed request').click();
  await expect.element(button('Use this data')).toBeEnabled();
  await button('Back to chat').click();
  await expect.element(request).toHaveValue('Explain the chart');
  await button('Discard').click();
  await expect.element(button('Review result')).not.toBeInTheDocument();
  expect(sent()).toEqual(before);
});

it('Back keeps the search running and Escape stops it without losing the earlier rows', async () => {
  await findDataKeys();
  const model = stubFindDataModel([...proposalAnswers(), proposalAnswers()[0]]);
  let signal: AbortSignal | undefined;
  let queries = 0;
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': (_, next) => {
      if (++queries <= 2) return Response.json({ ...RESULT, row_count: RESULT.rowCount });
      signal = next;
      return untilAborted(next);
    },
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  await expect.element(button('Use this data')).toBeEnabled();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill('Show 2024');
  await button('Send').click();
  await expect.poll(() => signal?.aborted).toBe(false);
  await button('Back to chat').click();
  await expect.element(studio.getByText('Searching OpenData…', { exact: true })).toBeVisible();
  expect(signal?.aborted).toBe(false);
  await request.fill('Keep this draft');
  await studio.userEvent.keyboard('{Escape}');
  await expect.poll(() => signal?.aborted).toBe(true);
  await button('Review result').click();
  await expect.element(button('Use this data')).toBeEnabled();
  expect([queries, model.bodies.length]).toEqual([3, 4]);
});

it('warns before unloading or leaving an unaccepted review even with the tray closed', async () => {
  const { studio, button } = await firstReview();
  const canLeave = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  await closePanel(studio);
  expect(canLeave()).toBe(false);
  const chart = location.hash;
  location.hash = '#/';
  await expect
    .element(
      studio.getByText('This result is not saved. Leaving will discard it.', { exact: true }),
    )
    .toBeVisible();
  await button('Stay').click();
  expect(location.hash).toBe(chart);
  location.hash = '#/';
  await button('Leave').click();
  await expect.poll(() => location.hash).toBe('#/');
  await expect.poll(canLeave).toBe(true);
  location.hash = chart;
  await expect.element(button('Resume search')).toBeVisible();
});

it('a second search waits for discard and Cancel keeps the pending result', async () => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  const network = queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  const { session } = studio.read();
  const sent = structuredClone([model.bodies, network.requests]);
  session.hideReview();
  const second = { ...FIND_REQUEST, question: 'New question' };
  session.findData(second);
  expect(session.view().findData?.replacement).toEqual(second);
  session.resolveReplacement(false);
  expect(session.view().findData?.request).toEqual(FIND_REQUEST);
  session.findData(second);
  session.resolveReplacement(true);
  await expect.poll(() => session.view().findData?.needs).toBe('send');
  expect(session.view().findData?.request).toEqual(second);
  expect(session.view().findData?.proposal).toBeUndefined();
  expect([model.bodies, network.requests]).toEqual(sent);
});

it('hidden chat can edit the chart and Check again only replans locally', async () => {
  await findDataKeys();
  const model = stubFindDataModel([
    ...proposalAnswers(),
    () => modelTools([{ name: 'text_set', input: { key: 'title', text: 'New title' } }]),
    () => modelText('Title changed.'),
  ]);
  const network = queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  const { session, editor } = studio.read();
  session.hideReview();
  session.send('Set the title to New title');
  await expect
    .poll(() => editor.commandDeps.getState().history.present.spec.chrome?.title)
    .toBe('New title');
  await expect.poll(() => session.view().running).toBe(false);
  session.openReview();
  expect(session.view().findData?.review?.status).toBe('stale');
  expect(await session.useProposal()).toBe(false);
  const sent = structuredClone([model.bodies, network.requests]);
  await session.checkReview();
  expect(session.view().findData?.review?.status).toBe('current');
  expect(await session.useProposal()).toBe(true);
  expect(editor.commandDeps.getState().history.present.spec.chrome?.title).toBe('New title');
  expect([model.bodies, network.requests]).toEqual(sent);
});

it('a model switch requires a local check and invalidates previous approval', async () => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  const network = queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  const { session } = studio.read();
  const sent = structuredClone([model.bodies, network.requests]);
  const before = session.view().findData?.review;
  session.hideReview();
  session.chooseModel('another-model');
  session.openReview();
  expect(session.view().findData?.review).toEqual({
    ...before,
    status: 'readOnly',
    reason: 'The model or workspace settings changed. Check this result again.',
    recheck: true,
  });
  expect(await session.useProposal()).toBe(false);
  await session.checkReview();
  expect(await session.useProposal(before?.options[0], true)).toBe(false);
  expect(await session.useProposal()).toBe(true);
  expect([model.bodies, network.requests]).toEqual(sent);
  await studio.read().editor.commandDeps.chart?.flush();
});

it.each(['replaceRecord', 'dispose'] as const)(
  '%s releases the finished rows while hidden',
  async (action) => {
    await findDataKeys();
    stubFindDataModel(proposalAnswers());
    queryNetwork();
    const studio = await renderFindDataSession();
    await sendSessionFindData(studio);
    await planReady(studio);
    const { session } = studio.read();
    session.hideReview();
    if (action === 'replaceRecord') {
      session.replaceRecord(null);
      expect(studio.read().editor.commandDeps.getState().findDataRequest === null).toBe(true);
    } else session.dispose();
    expect(session.view().findData).toBeUndefined();
    expect(await session.useProposal()).toBe(false);
  },
);

it('a changed workspace policy requires review and revoked access drops the rows', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server, { ownKeys: false });
  const opened = await openStore();
  if (!opened.token) throw new Error('Expected a workspace token.');
  const { deps } = editorOver(pendingTableProject('Rent'));
  const session = createAssistantSession({
    commands: deps,
    record: null,
    hostname: location.hostname,
    organization: {
      host: location.host,
      transport: createOrganizationTransport(opened.token, (input, init) =>
        globalThis.fetch(input, init),
      ),
    },
    saveRecord(record) {
      deps.dispatch({ type: 'assistantRecordChanged', record });
    },
  });
  onTestFinished(() => session.dispose());
  await findDataKeys({ model: false });
  const network = queryNetwork();
  const tool = modelTools([{ name: 'propose_data', input: proposedData().proposal }]);
  await server.provider.queue(CHAT, { frames: [await tool.text()] });
  await server.provider.queue(CHAT, { frames: textFrames('Ready.', 5, 6) });
  await session.restore();
  session.findData(FIND_REQUEST);
  await expect.poll(() => session.view().findData?.needs).toBe('send');
  session.sendFindData(FIND_REQUEST.question);
  await expect.poll(() => session.view().findData?.running).toBe(false);
  expect(session.view().findData?.review?.status).toBe('current');
  const requests = structuredClone(network.requests);
  session.hideReview();
  await policy(server, { sendRows: false });
  await session.restore();
  expect(session.view().findData?.review?.reason).toBe(
    'The model or workspace settings changed. Check this result again.',
  );
  await session.checkReview();
  expect(session.view().findData?.review?.status).toBe('current');
  await policy(server, { enabled: false });
  await session.restore();
  expect(session.view().findData).toBeUndefined();
  expect(deps.getState().findDataRequest === null).toBe(true);
  expect(network.requests).toEqual(requests);
});

it('cancelling a second chat handoff settles only that reply and preserves the first review', async () => {
  await findDataKeys();
  const handoff = () =>
    modelTools([{ name: 'revise_opendata', input: { question: 'Show recent rent' } }]);
  const model = stubFindDataModel([...proposalAnswers(), handoff, ...proposalAnswers(), handoff]);
  const network = queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  const { session } = studio.read();
  expect(await session.useProposal()).toBe(true);
  session.send('Show recent rent');
  await planReady(studio);
  session.hideReview();
  const requests = structuredClone(network.requests);
  session.send('And the previous year');
  await expect.poll(() => session.view().findData?.replacement?.question).toBe('Show recent rent');
  session.resolveReplacement(false);
  const replies = () =>
    session
      .view()
      .transcript.entries.flatMap((entry) => (entry.role === 'assistant' ? [entry.text] : []));
  expect(replies()).toEqual([
    'The OpenData result is ready for review.',
    'The new data request was cancelled.',
  ]);
  session.cancelDataRevision();
  expect(replies()).toEqual([
    'The OpenData result was discarded.',
    'The new data request was cancelled.',
  ]);
  expect(network.requests).toEqual(requests);
  expect(model.bodies).toHaveLength(8);
});

it('Stop during credential lookup does not start the submitted revision', async () => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  const network = queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  const { session } = studio.read();
  const before = structuredClone([model.bodies, network.requests]);
  const plan = session.view().findData;
  session.reviseProposal('Just Iowa');
  session.stop();
  expect(session.view().findData).toEqual({ ...plan, error: 'Stopped searching for data.' });
  expect([model.bodies, network.requests]).toEqual(before);
});

it('a changed library session drops the hidden result before a late answer can replace it', async () => {
  await findDataKeys();
  let signal: AbortSignal | undefined;
  stubFindDataModel([
    ...proposalAnswers(),
    (_body, next) => {
      signal = next;
      return untilAborted(next);
    },
  ]);
  queryNetwork();
  const studio = await renderFindDataSession();
  const { session } = studio.read();
  let value = 'original-session';
  const owner = await openSessionOwner({
    location: { kind: 'server', host: 'studio.example' },
    token: { currentToken: () => value, refreshToken: async () => value },
  });
  if (!owner) throw new Error('Expected a library owner.');
  session.reviewContextChanged(owner);
  await sendSessionFindData(studio);
  await planReady(studio);
  session.reviseProposal('Just Iowa');
  await expect.poll(() => signal?.aborted).toBe(false);
  session.hideReview();
  value = 'another-member';
  session.editorChanged();
  await expect.poll(() => signal?.aborted).toBe(true);
  await expect.poll(() => session.view().running).toBe(false);
  expect(session.view().findData).toBeUndefined();
  expect(await session.useProposal()).toBe(false);
  expect(studio.read().editor.commandDeps.getState().findDataRequest === null).toBe(true);
});

it.each(['Discard', 'New conversation'])(
  '%s restores both dataset links on an empty draft',
  async (action) => {
    const { studio, button, sent } = await firstReview();
    const before = sent();
    const href = `#/new/find?chart=${location.hash.split('/')[2]}`;
    const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
    const data = studio.getByRole('region', { name: 'Data search unavailable' });
    if (action === 'Discard') await button('Discard').click();
    else {
      await button('Assistant options').click();
      await studio.getByRole('menuitem', { name: 'New conversation' }).click();
    }
    for (const region of [panel, data]) {
      await expect
        .element(region.getByRole('link', { name: 'Search public data' }))
        .toHaveAttribute('href', href);
    }
    expect(sent()).toEqual(before);
  },
);

it.each(['sign-out', 'workspace change'])(
  'clears the private opening question on %s',
  async (change) => {
    await findDataKeys();
    stubFindDataModel([]);
    const studio = await renderFindDataSession();
    const { session, editor } = studio.read();
    await expect.poll(() => session.view().findData?.needs).toBe('send');
    expect(editor.commandDeps.getState().findDataRequest).toEqual(FIND_REQUEST);
    const owner = await openSessionOwner({ location: { kind: 'browser' } });
    session.reviewContextChanged(owner);
    if (change === 'sign-out') {
      editor.commandDeps.dispatch({ type: 'saveStopped', signedOut: true });
      session.editorChanged();
    } else session.reviewContextChanged(null);
    expect(session.view().findData).toBeUndefined();
    expect(editor.commandDeps.getState().findDataRequest === null).toBe(true);
  },
);
