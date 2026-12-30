/** Exercises building and picking assistant candidates: copies of the request-time chart, undo steps, stale picks, refusals and viewer tabs. */

import { CANDIDATES_PROMPT, SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import setTitleRecording from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { editorAssistantTools } from '@openstudio/core/assistant/tools';
import { describe, expect, it } from 'vitest';
import { assistantChart } from '../test/assistant-projects';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { MODEL_BASE, type ModelBody, modelText, stubCustomModel } from '../test/network/models';
import { refuseRequests, STUDIO_V1 } from '../test/network/studio-server';
import { enableAssistant, textFrames } from '../test/organization-assistant';
import {
  applied,
  connectedSession,
  editorHarness,
  expectedItems,
  REQUEST,
  SECOND_CALLS,
  stubProvider,
  suggested,
  TURN_1,
  TURN_2,
  TURN_3,
} from './assistant-candidates.test-support';
import { buildTurnMessage } from './assistant-preview';
import { createAssistantSession } from './assistant-session';
import { registerSessionCleanup, TEST_KEY } from './assistant-session.test-support';
import { createOrganizationTransport } from './organization';
import { CHAT } from './organization.test-support';

const VIEWER_REFUSAL = 'This chart is open in another tab. Take over to edit here.';

describe('assistant candidates', () => {
  it('builds three candidates on copies of the request-time chart without touching history or the conversation', async () => {
    const provider = stubProvider([TURN_1, TURN_2, TURN_3, ...setTitleRecording.exchanges]);
    const initial = assistantChart();
    const harness = editorHarness(initial);
    const session = await connectedSession(harness);
    const historyBefore = harness.state().history;

    session.suggestCharts('   ');
    expect(session.view().candidates).toBeUndefined();
    await suggested(session);

    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: expectedItems(initial),
      running: false,
      usage: { inputTokens: 1200, outputTokens: 136, costUsd: 0.0035, rounds: 3, pricedRounds: 3 },
    });
    expect(harness.state().history).toBe(historyBefore);
    expect(session.view().transcript.entries).toEqual([]);
    expect(session.view().usage).toEqual({
      inputTokens: 1200,
      outputTokens: 136,
      costUsd: 0.0035,
      rounds: 3,
      pricedRounds: 3,
    });
    expect(provider.chatBodies).toHaveLength(3);
    const [first] = provider.chatBodies;
    expect(first.messages).toEqual([
      { role: 'system', content: `${SYSTEM_PROMPT}\n\n${CANDIDATES_PROMPT}` },
      { role: 'user', content: buildTurnMessage(initial, false, REQUEST).text },
    ]);
    expect(first.tools.map((tool) => tool.function.name).sort()).toEqual(
      [
        ...editorAssistantTools().map((tool) => tool.name),
        'compute_rows',
        'start_candidate',
      ].sort(),
    );

    session.send('Update the title');
    await expect.poll(() => session.view().running).toBe(false);
    expect(provider.chatBodies[3].messages).toEqual([
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: buildTurnMessage(initial, false, 'Update the title').text },
    ]);
  });

  it('applies a picked candidate as one undo step, then offers the choices again only after Undo', async () => {
    stubProvider([TURN_1, TURN_2, TURN_3]);
    const initial = assistantChart();
    const harness = editorHarness(initial);
    const session = await connectedSession(harness);
    await suggested(session);

    expect(session.pickCandidate(1)).toBe(true);
    const afterPick = harness.state().history;
    expect(afterPick.past.map((entry) => entry.label)).toEqual(['Assistant: Revenue trend']);
    expect(afterPick.present).toEqual(expectedItems(initial)[1].project);
    expect(session.view().candidates).toBeUndefined();

    expect(session.pickCandidate(1)).toBe(false);
    expect(harness.state().history).toBe(afterPick);
    harness.dispatch({ type: 'undone' });
    expect(harness.state().history.present).toBe(initial);
    expect(session.view().candidates?.items).toEqual(expectedItems(initial));
    expect(session.pickCandidate(0)).toBe(true);
    expect(harness.state().history.present).toEqual(expectedItems(initial)[0].project);
  });

  it('shows the refusal and changes nothing when the present chart refuses a candidate', async () => {
    stubProvider([TURN_1, TURN_2, TURN_3]);
    const harness = editorHarness(assistantChart());
    const session = await connectedSession(harness);
    await suggested(session);
    expect(
      harness.commands.apply({
        name: 'data.renameColumn',
        input: { column: 'company', name: 'Business' },
      }),
    ).toBe(true);
    const historyBefore = harness.state().history;

    expect(session.pickCandidate(2)).toBe(false);

    expect(harness.state().history).toBe(historyBefore);
    expect(session.view().candidates?.error).toBe('This suggestion no longer fits the data');
    expect(session.view().candidates?.body).toBe(
      '“company” is not in the table. Choose a column in the table to edit.',
    );
    expect(session.view().candidates?.items).toHaveLength(3);
  });

  it('applies a stale but compatible pick on top of the edited chart, after a manual edit that did not interrupt the suggestion', async () => {
    const gate = Promise.withResolvers<void>();
    const provider = stubProvider([TURN_1, { after: gate.promise, exchange: TURN_2 }, TURN_3]);
    const initial = assistantChart();
    const harness = editorHarness(initial);
    const session = await connectedSession(harness);

    session.suggestCharts(REQUEST);
    await expect.poll(() => provider.held()).toBe(true);
    expect(
      harness.commands.apply({
        name: 'text.set',
        input: { key: 'footer', text: 'Source: filings' },
      }),
    ).toBe(true);
    session.editorChanged();
    const edited = harness.state().history.present;
    gate.resolve();
    await expect.poll(() => session.view().running).toBe(false);

    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: expectedItems(initial),
      running: false,
      usage: { inputTokens: 1200, outputTokens: 136, costUsd: 0.0035, rounds: 3, pricedRounds: 3 },
    });
    expect(session.pickCandidate(1)).toBe(true);
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Set the notes to “Source: filings”',
      'Assistant: Revenue trend',
    ]);
    expect(harness.state().history.present).toEqual(applied(edited, SECOND_CALLS));
  });

  it('neither suggests nor picks in a viewer tab', async () => {
    const provider = stubProvider([TURN_1, TURN_2, TURN_3]);
    const harness = editorHarness(assistantChart());
    const session = await connectedSession(harness);
    harness.dispatch({ type: 'chartLockLost' });
    session.editorChanged();

    session.suggestCharts(REQUEST);
    expect(session.view().running).toBe(false);
    expect(session.view().candidates).toBeUndefined();
    expect(provider.chatBodies).toEqual([]);

    harness.dispatch({ type: 'chartLockGained' });
    await suggested(session);
    harness.dispatch({ type: 'chartLockLost' });
    session.editorChanged();
    const historyBefore = harness.state().history;

    expect(session.pickCandidate(0)).toBe(false);
    expect(harness.state().history).toBe(historyBefore);
    expect(session.view().candidates?.body).toBe(VIEWER_REFUSAL);
  });

  it('stops a suggestion when the chart lock is lost and refuses to pick what it kept', async () => {
    const provider = stubProvider([TURN_1]);
    const initial = assistantChart();
    const harness = editorHarness(initial);
    const session = await connectedSession(harness);

    session.suggestCharts(REQUEST);
    await expect.poll(() => provider.held()).toBe(true);
    harness.dispatch({ type: 'chartLockLost' });
    session.editorChanged();
    await expect.poll(() => session.view().running).toBe(false);

    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: expectedItems(initial, [0]),
      running: false,
      usage: { inputTokens: 300, outputTokens: 90, costUsd: 0.002, rounds: 1, pricedRounds: 1 },
    });
    expect(session.pickCandidate(0)).toBe(false);
    expect(harness.state().history.present).toBe(initial);
    expect(session.view().candidates?.body).toBe(VIEWER_REFUSAL);
  });
});

function workspaceSession(server: Awaited<ReturnType<typeof accountsServer>>) {
  const harness = editorHarness(assistantChart());
  const session = createAssistantSession({
    organization: {
      host: location.host,
      transport: createOrganizationTransport(
        { currentToken: () => server.token, refreshToken: async () => null },
        (input, init) => globalThis.fetch(input, init),
      ),
    },
    commands: harness.deps,
    record: { sendRows: true, transcript: { entries: [] } },
    saveRecord: harness.saveRecord,
    hostname: 'localhost',
  });
  registerSessionCleanup(session);
  return session;
}

function suggestionRows(body: unknown) {
  const content = (body as ModelBody).messages.at(-1)?.content;
  for (const rows of [true, false]) {
    if (content === buildTurnMessage(assistantChart(), rows, REQUEST).text) return rows;
  }
  throw new Error('Unexpected suggestion request.');
}

it('withholds saved rows from suggestions when workspace settings are unavailable', async () => {
  const server = await accountsServer({ as: 'member' });
  const session = workspaceSession(server);
  network.use(refuseRequests('GET', (path) => path === `${STUDIO_V1}/assistant`, { status: 500 }));
  await session.restore();
  expect(session.view().organization?.status).toBe('unavailable');
  const { bodies } = stubCustomModel([() => modelText('Done.')]);
  await session.connect({
    provider: 'custom',
    baseUrl: MODEL_BASE,
    model: 'test-model',
    key: TEST_KEY,
    remember: false,
  });
  await suggested(session);
  expect(bodies.map(suggestionRows)).toEqual([false]);
});

it('withholds explicit rows from suggestions after a previously allowed policy fails to refresh', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server);
  const session = workspaceSession(server);
  await session.restore();
  session.setSendRows(true);
  await server.provider.queue(CHAT, { frames: textFrames('Done.', 1, 1) });
  await suggested(session);
  network.use(refuseRequests('GET', (path) => path === `${STUDIO_V1}/assistant`, { status: 500 }));
  await session.restore();
  expect(session.view().organization?.error).toBeTruthy();
  await server.provider.queue(CHAT, { frames: textFrames('Done.', 1, 1) });
  await suggested(session);
  const chats = (await server.provider.requests()).filter(({ path }) => path === CHAT);
  expect(chats.map(({ body }) => suggestionRows(body))).toEqual([true, false]);
});
