/** Exercises the chart's image and SVG sharing switch: its default, its saved record, a viewer tab, a replaced record, a reopened chart and workspace row policy. */

import { parseProject } from '@openstudio/core/project';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { deleteDB } from 'idb';
import { expect, it, onTestFinished } from 'vitest';
import { createChartSession, openChart } from '../charts/chart-session';
import { LIBRARY_DB, openStore } from '../store/open-store';
import { assistantChart } from '../test/assistant-projects';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { stubCustomModel } from '../test/network/models';
import { refuseRequests, STUDIO_V1 } from '../test/network/studio-server';
import { enableAssistant } from '../test/organization-assistant';
import { createAssistantSession } from './assistant-session';
import {
  connectedSession,
  createHeldStreamResponse,
  expectTranscript,
  liveEditorDeps,
  registerSessionCleanup,
  STOPPED_COPY,
} from './assistant-session.test-support';
import { createOrganizationTransport } from './organization';

const conversation: AssistantRecord['transcript'] = {
  entries: [{ role: 'you', id: 'request', text: 'Make the title clearer' }],
};

function sessionFor(record: AssistantRecord | null, harness = liveEditorDeps(assistantChart())) {
  const session = createAssistantSession({
    commands: harness.deps,
    record,
    saveRecord: harness.saveRecord,
    hostname: 'localhost',
  });
  registerSessionCleanup(session);
  return { session, harness };
}

it('starts with image sharing off for a new chart and for a record saved before the switch', () => {
  const fresh = sessionFor(null).session.view();
  const old = sessionFor({ sendRows: true, transcript: conversation }).session.view();
  expect([fresh.sendRows, fresh.sendImages, old.sendRows, old.sendImages]).toEqual([
    false,
    false,
    true,
    false,
  ]);
});

it('saves the image switch with the chart, apart from the rows switch, and drops it when off', () => {
  const { session, harness } = sessionFor({ sendRows: false, transcript: conversation });
  session.setSendImages(true);
  expect([session.view().sendRows, session.view().sendImages]).toEqual([false, true]);
  session.setSendRows(true);
  expect([session.view().sendRows, session.view().sendImages]).toEqual([true, true]);
  session.setSendImages(false);
  expect([session.view().sendRows, session.view().sendImages]).toEqual([true, false]);
  expect(harness.savedRecords).toEqual([
    { sendRows: false, sendImages: true, transcript: conversation },
    { sendRows: true, sendImages: true, transcript: conversation },
    { sendRows: true, transcript: conversation },
  ]);
  expect('sendImages' in harness.savedRecords[2]).toBe(false);
});

it('stops sharing images in a tab that loses the chart lock and leaves the switch alone there', () => {
  const { session, harness } = sessionFor({
    sendRows: false,
    sendImages: true,
    transcript: conversation,
  });
  expect(session.view().sendImages).toBe(true);
  harness.dispatch({ type: 'chartLockLost' });
  session.editorChanged();
  expect([session.view().readOnly, session.view().sendImages]).toEqual([true, false]);
  session.setSendImages(false);
  session.setSendImages(true);
  expect(harness.savedRecords).toEqual([]);
});

it('takes the image switch from a replacing record and turns it off when the record goes', () => {
  const { session, harness } = sessionFor({
    sendRows: false,
    sendImages: true,
    transcript: conversation,
  });
  const seen = [session.view().sendImages];
  session.replaceRecord({ sendRows: true, transcript: conversation });
  seen.push(session.view().sendImages);
  session.replaceRecord({ sendRows: false, sendImages: true, transcript: { entries: [] } });
  seen.push(session.view().sendImages);
  session.replaceRecord(null);
  seen.push(session.view().sendImages);
  expect(seen).toEqual([true, false, true, false]);
  expect(harness.savedRecords).toEqual([]);
});

it('keeps the image switch across a chart reopen through browser storage until it is turned off', async () => {
  await deleteDB(LIBRARY_DB);
  onTestFinished(() => deleteDB(LIBRARY_DB));
  const opened = await openStore();
  if (opened.unavailableReason) throw new Error(opened.unavailableReason);
  const store = opened.store;
  const record = chartFixture();
  await store.put(record);
  const project = parseProject(record.body);

  async function reopenedView(change: (session: ReturnType<typeof sessionFor>['session']) => void) {
    const chart = await openChart(store, record.meta.id);
    if (chart.status !== 'ready') throw new Error('Expected a readable chart.');
    const { session, harness } = sessionFor(chart.assistant ?? null, liveEditorDeps(project));
    change(session);
    const saving = createChartSession(
      store,
      chart,
      {
        now: () => 200,
        assistant: () => harness.savedRecords.at(-1) ?? null,
      },
      { kind: 'browser' },
    );
    await saving.save(project);
    session.dispose();
    const reopened = await openChart(store, record.meta.id);
    if (reopened.status !== 'ready') throw new Error('Expected a readable chart.');
    return sessionFor(reopened.assistant ?? null).session.view().sendImages;
  }

  expect(await reopenedView((session) => session.setSendImages(true))).toBe(true);
  expect(await reopenedView((session) => session.setSendRows(true))).toBe(true);
  expect(await reopenedView((session) => session.setSendImages(false))).toBe(false);
  expect(await store.getAssistant(record.meta.id)).toEqual({
    sendRows: true,
    transcript: { entries: [] },
  });
});

it('withholds images while the workspace withholds rows and refuses to turn the switch on', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server, { sendRows: false });
  const harness = liveEditorDeps(assistantChart());
  const withSwitch = (record: AssistantRecord | null) => {
    const session = createAssistantSession({
      organization: {
        host: location.host,
        transport: createOrganizationTransport(
          { currentToken: () => server.token, refreshToken: async () => null },
          (input, init) => globalThis.fetch(input, init),
        ),
      },
      commands: harness.deps,
      record,
      saveRecord: harness.saveRecord,
      hostname: 'localhost',
    });
    registerSessionCleanup(session);
    return session;
  };
  const saved = withSwitch({ sendRows: false, sendImages: true, transcript: conversation });
  const unset = withSwitch(null);
  expect(saved.view().sendImages).toBe(false);
  expect(saved.view().imageRestriction).toBe('Loading workspace sharing settings.');
  await Promise.all([saved.restore(), unset.restore()]);
  expect([saved.view().organization?.rows, saved.view().sendImages]).toEqual([false, false]);
  unset.setSendImages(true);
  saved.setSendImages(false);
  expect([unset.view().sendImages, saved.view().sendImages]).toEqual([false, false]);
  expect(harness.savedRecords).toEqual([{ sendRows: false, transcript: conversation }]);
  network.use(refuseRequests('GET', (path) => path === `${STUDIO_V1}/assistant`, { status: 500 }));
  const unavailable = withSwitch({ sendRows: false, sendImages: true, transcript: conversation });
  await unavailable.restore();
  expect(unavailable.view().organization?.status).toBe('unavailable');
  expect(unavailable.view().sendImages).toBe(false);
});

it('stops the current reply on revocation even if the author immediately allows images again', async () => {
  const { bodies } = stubCustomModel([
    (_body, signal) => createHeldStreamResponse(signal).response,
  ]);
  const session = await connectedSession(liveEditorDeps(assistantChart()));
  session.setSendImages(true);
  session.send('Look at the chart');
  await expect.poll(() => bodies[0]?.messages.at(-1)?.content).toContain('Look at the chart');
  session.setSendImages(false);
  session.setSendImages(true);
  await expect.poll(() => session.view().running).toBe(false);
  expectTranscript(session, [
    { role: 'you', text: 'Look at the chart' },
    { role: 'assistant', text: '', changes: [], status: 'stopped', error: STOPPED_COPY },
  ]);
});
