/** Checks the action and destination before the author opens the exact preview. */
import { expect, it } from 'vitest';

import type { AssistantView } from './assistant-session';
import { pendingOperation, requestDisclosure } from './request-disclosure';

const view: AssistantView = {
  connection: {
    state: 'connected',
    key: { provider: 'anthropic', remembered: false, label: 'masked' },
    model: 'test',
    models: [],
  },
  restoring: false,
  running: false,
  readOnly: false,
  sendRows: false,
  rowSharing: { state: 'off', send: false },
  sendImages: false,
  transcript: { entries: [] },
  recordVersion: 0,
};
const FIND_REQUEST = {
  question: 'Find rent',
  dataset: 'city/rent',
  summary: {
    ref: 'city/rent',
    provider: 'city',
    slug: 'rent',
    name: 'Rent',
    pageUrl: 'https://tryopendata.ai/datasets/city/rent',
    columns: [],
    views: [],
    limitations: [],
  },
};
const search = { request: FIND_REQUEST, steps: [], running: false };
const preview = { parts: [{ label: 'Question', text: 'Find rent' }], body: '{}' };

it('keeps a hidden review out of Send and gives Suggest its own operation', () => {
  const revision = { ...search, request: { ...FIND_REQUEST, revision: true as const } };
  const hidden = { ...view, findData: { ...revision, visibility: 'hidden' as const } };
  expect([
    pendingOperation({ ...view, findData: search }, false),
    pendingOperation({ ...view, findData: revision }, false),
    pendingOperation(hidden, false),
    pendingOperation(hidden, true),
  ]).toEqual(['findData', 'reviseData', 'edit', 'suggest']);
});

it('withholds the body but keeps the content list when Send is unavailable', () => {
  if (view.connection.state !== 'connected') throw Error('Expected a connection');
  const blocked: AssistantView[] = [
    { ...view, connection: { ...view.connection, model: '' } },
    { ...view, findData: { ...search, needs: 'opendata' } },
    {
      ...view,
      organization: { host: 'studio.test', status: 'unavailable', rows: false, ownKeys: false },
    },
    { ...view, readOnly: true },
  ];
  expect(
    blocked.map((current) => {
      const { parts, body, blocked } = requestDisclosure({
        operation: pendingOperation(current, false),
        view: current,
        preview,
      });
      return [parts, body, blocked];
    }),
  ).toEqual([
    [preview.parts, undefined, 'Choose a model to send.'],
    [preview.parts, undefined, 'Connect OpenData to send.'],
    [
      preview.parts,
      undefined,
      'Workspace settings are unavailable. Reopen the assistant to try again.',
    ],
    [preview.parts, undefined, 'This chart is read-only in this tab.'],
  ]);
});

it('names the workspace route and distinguishes saved parameters from retained review history', () => {
  if (view.connection.state !== 'connected') throw Error('Expected a connection');
  const connection = { ...view.connection, organization: true as const };
  const request = { ...FIND_REQUEST, revision: true as const };
  const describe = (needs?: 'send') =>
    requestDisclosure({
      operation: 'reviseData',
      view: { ...view, connection, findData: { ...search, request, needs } },
      preview,
    });
  const common = { operation: 'reviseData', route: 'workspace', provider: 'Anthropic', ...preview };
  expect([describe('send'), describe()]).toEqual([
    {
      ...common,
      summary:
        'Reviewing a data change sends your question, saved SQL and parameters to Anthropic through this workspace’s server. OpenData may receive searches and SQL. The model may then see metadata, up to 5 samples per column and up to 50 public preview rows.',
    },
    {
      ...common,
      summary:
        'Send passes your follow-up and any retained review history to Anthropic through this workspace’s server. OpenData may receive searches and SQL. The model may then see metadata, up to 5 samples per column and up to 50 public preview rows.',
    },
  ]);
});
