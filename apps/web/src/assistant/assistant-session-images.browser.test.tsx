/** Exercises the chart's image and SVG sharing switch: its default, its saved record, a viewer tab, a replaced record, a reopened chart and workspace row policy. */

import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { expect, it } from 'vitest';
import { assistantChart } from '../test/assistant-projects';
import { findDataKeys, renderFindDataSession } from '../test/find-data';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { stubCustomModel, stubFindDataModel } from '../test/network/models';
import { refuseRequests, STUDIO_V1 } from '../test/network/studio-server';
import { enableAssistant } from '../test/organization-assistant';
import { type AssistantSession, createAssistantSession } from './assistant-session';
import {
  connectedSession,
  createHeldStreamResponse,
  expectTranscript,
  liveEditorDeps,
  registerSessionCleanup,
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

async function shared() {
  stubCustomModel([]);
  const harness = liveEditorDeps(assistantChart());
  const session = await connectedSession(harness);
  session.setSendImages(true);
  const saved = harness.savedRecords.at(-1);
  if (!saved?.imageScope) throw new Error('Expected a scoped image choice.');
  return { session, harness, saved };
}

it('starts with image sharing off for a new chart and for records saved before choices had a scope', () => {
  const views = [
    null,
    { sendRows: true, transcript: conversation },
    { sendRows: true, sendImages: true, transcript: conversation },
  ].map((record) => sessionFor(record).session.view());
  expect(views.map(({ sendRows, sendImages }) => [sendRows, sendImages])).toEqual([
    [false, false],
    [false, false],
    [false, false],
  ]);
});

it('saves the image switch with the chart, apart from the rows switch, and drops it when off', async () => {
  const { session, harness, saved } = await shared();
  const seen = [[session.view().sendRows, session.view().sendImages]];
  session.setSendRows(true);
  seen.push([session.view().sendRows, session.view().sendImages]);
  session.setSendImages(false);
  seen.push([session.view().sendRows, session.view().sendImages]);
  expect(seen).toEqual([
    [false, true],
    [true, true],
    [true, false],
  ]);
  const scope = saved.imageScope;
  const transcript = { entries: [] };
  expect(harness.savedRecords.slice(-3)).toEqual([
    { sendRows: false, sendImages: true, imageScope: scope, transcript },
    {
      sendRows: false,
      rowChoice: 'on',
      rowScope: scope,
      sendImages: true,
      imageScope: scope,
      transcript,
    },
    { sendRows: false, rowChoice: 'on', rowScope: scope, transcript },
  ]);
});

it('stops sharing images in a tab that loses the chart lock and leaves the switch alone there', async () => {
  const { session, harness } = await shared();
  const before = structuredClone(harness.savedRecords);
  expect(session.view().sendImages).toBe(true);
  harness.dispatch({ type: 'chartLockLost' });
  session.editorChanged();
  expect([session.view().readOnly, session.view().sendImages]).toEqual([true, false]);
  session.setSendImages(false);
  session.setSendImages(true);
  expect(harness.savedRecords).toEqual(before);
});

it('takes the image switch from a replacing record and turns it off when the record goes', async () => {
  const { session, harness, saved } = await shared();
  const before = structuredClone(harness.savedRecords);
  const seen = [session.view().sendImages];
  session.replaceRecord({ sendRows: true, transcript: conversation });
  seen.push(session.view().sendImages);
  session.replaceRecord({ ...saved, transcript: { entries: [] } });
  seen.push(session.view().sendImages);
  session.replaceRecord(null);
  seen.push(session.view().sendImages);
  expect(seen).toEqual([true, false, true, false]);
  expect(harness.savedRecords).toEqual(before);
});

it('keeps the image switch across a chart reopen through browser storage until it is turned off', async () => {
  await findDataKeys();
  stubFindDataModel([]);
  const studio = await renderFindDataSession({ flagged: false, project: assistantChart() });
  async function reopenedView(change: (session: AssistantSession) => void) {
    const { session, editor } = studio.read();
    change(session);
    await editor.commandDeps.chart?.flush();
    await studio.reopen();
    const { sendRows, sendImages } = studio.read().view;
    return [sendRows, sendImages];
  }
  expect(await reopenedView((session) => session.setSendImages(true))).toEqual([false, true]);
  expect(await reopenedView((session) => session.setSendRows(true))).toEqual([true, true]);
  expect(await reopenedView((session) => session.setSendImages(false))).toEqual([true, false]);
  expect(await studio.store.getAssistant(studio.id)).toEqual({
    sendRows: false,
    rowChoice: 'on',
    rowScope: expect.objectContaining({ chart: studio.id, via: 'chart' }),
    transcript: { entries: [] },
  });
});

it('withholds images once the workspace withholds rows and refuses to turn the switch on', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server);
  const harness = liveEditorDeps(assistantChart());
  const session = createAssistantSession({
    organization: {
      host: location.host,
      transport: createOrganizationTransport(
        { currentToken: () => server.token, refreshToken: async () => null },
        (input, init) => globalThis.fetch(input, init),
      ),
    },
    commands: harness.deps,
    record: null,
    saveRecord: harness.saveRecord,
    hostname: 'localhost',
  });
  registerSessionCleanup(session);
  expect(session.view().imageRestriction).toBe('Loading workspace sharing settings.');
  await session.restore();
  session.setSendImages(true);
  expect([session.view().organization?.rows, session.view().sendImages]).toEqual([true, true]);
  await enableAssistant(server, { sendRows: false });
  await session.restore();
  expect([session.view().organization?.rows, session.view().sendImages]).toEqual([false, false]);
  const before = structuredClone(harness.savedRecords);
  session.setSendImages(true);
  expect(session.view().sendImages).toBe(false);
  expect(harness.savedRecords).toEqual(before);
  await enableAssistant(server);
  await session.restore();
  expect(session.view().sendImages).toBe(true);
  network.use(refuseRequests('GET', (path) => path === `${STUDIO_V1}/assistant`, { status: 500 }));
  await session.restore();
  expect(session.view().organization?.error).toBeTruthy();
  expect(session.view().sendImages).toBe(false);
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
    {
      role: 'assistant',
      text: '',
      changes: [],
      status: 'stopped',
      error: 'Stopped because image sharing was turned off.',
    },
  ]);
});
