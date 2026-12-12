/** Exercises building and picking assistant candidates: copies of the request-time chart, undo steps, stale picks, refusals and viewer tabs. */

import { CANDIDATES_PROMPT, SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import setTitleRecording from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { editorAssistantTools } from '@openstudio/core/assistant/tools';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { describe, expect, it } from 'vitest';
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

const VIEWER_REFUSAL = 'This chart is open in another tab. Take over to edit here.';

describe('assistant candidates', () => {
  it('builds three candidates on copies of the request-time chart without touching history or the conversation', async () => {
    const provider = stubProvider([TURN_1, TURN_2, TURN_3, ...setTitleRecording.exchanges]);
    const initial = newProject(structuredClone(revenueSpec));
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
    });
    expect(harness.state().history).toBe(historyBefore);
    expect(session.view().transcript.entries).toEqual([]);
    expect(session.view().costUsd).toBe(0.0035);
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

  it('applies a picked candidate as one undo step, then has nothing left to pick', async () => {
    stubProvider([TURN_1, TURN_2, TURN_3]);
    const initial = newProject(structuredClone(revenueSpec));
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
  });

  it('shows the refusal and changes nothing when the present chart refuses a candidate', async () => {
    stubProvider([TURN_1, TURN_2, TURN_3]);
    const harness = editorHarness(newProject(structuredClone(revenueSpec)));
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
    const initial = newProject(structuredClone(revenueSpec));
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
    const harness = editorHarness(newProject(structuredClone(revenueSpec)));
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
    const initial = newProject(structuredClone(revenueSpec));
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
    });
    expect(session.pickCandidate(0)).toBe(false);
    expect(harness.state().history.present).toBe(initial);
    expect(session.view().candidates?.body).toBe(VIEWER_REFUSAL);
  });
});
