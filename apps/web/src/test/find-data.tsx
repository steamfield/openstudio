/** Real editor/store/session harness and external model network for find-data acceptance. */
import '@opendata-ai/openchart-core/styles.css';
import '../styles/app.css';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { type StudioProject, serializeProject } from '@openstudio/core/project';
import { recordFor } from '@openstudio/library/chart-record';
import { deleteDB } from 'idb';
import { useEffect } from 'react';
import { expect, onTestFinished, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { chartHash } from '../app/routes';
import { StoreProvider } from '../app/StoreProvider';
import type { AssistantSession, AssistantView, FindDataStep } from '../assistant/assistant-session';
import { forgetKey, forgetOpenDataKey, keepKey, keepOpenDataKey } from '../assistant/keys/vault';
import { useAssistant } from '../assistant/useAssistant';
import { type EditorApi, EditorProvider, useEditor } from '../editor/EditorProvider';
import type { DatasetSummary, QueryResult } from '../opendata/client';
import { FIND_DATA_STATE_KEY, type FindDataRequest } from '../opendata/request';
import { importedFromResult } from '../opendata/rows';
import type { ProposedData } from '../opendata/tools';
import { LIBRARY_DB, openStore } from '../store/open-store';
import { THEMES_DB } from '../store/open-theme-store';
import { FAIR_MARKET_RENTS } from './opendata';

export const OD_KEY = `od_live_${'a1B2c3D4'.repeat(4)}`;
export const MODEL_BASE = 'http://localhost:11434/v1';
export const QUESTION = 'How does rent compare across states?';
export const DATASET: DatasetSummary = {
  ref: 'hud/fair-market-rents',
  provider: 'hud',
  slug: 'fair-market-rents',
  name: FAIR_MARKET_RENTS.name,
  rows: FAIR_MARKET_RENTS.rows,
  agency: FAIR_MARKET_RENTS.provider_name,
  descriptionLayman: FAIR_MARKET_RENTS.description_layman,
  limitations: FAIR_MARKET_RENTS.known_limitations ?? [],
  period: '2005–2025',
  lastUpdated: FAIR_MARKET_RENTS.last_synced_at,
  columns: [],
  views: [],
  pageUrl: 'https://tryopendata.ai/datasets/hud/fair-market-rents',
};
export const FIND_REQUEST: FindDataRequest = {
  question: QUESTION,
  dataset: DATASET.ref,
  summary: DATASET,
};
export const SQL =
  'SELECT State, AVG(Rent) AS Rent FROM "hud/fair-market-rents" WHERE Year >= 2015 GROUP BY State ORDER BY Rent DESC LIMIT 10';
export const PREVIEW_SQL = SQL.replace('LIMIT 10', 'LIMIT 50');
export const PREVIEW_STEP: FindDataStep = {
  sentence: 'Checking rent by state.',
  sql: PREVIEW_SQL,
};
export const PROPOSAL_STEP: FindDataStep = {
  sentence: 'Average rent in each state since 2015.',
  sql: SQL,
};
export const RESULT: QueryResult = {
  columns: ['State', 'Rent'],
  types: ['VARCHAR', 'DOUBLE'],
  rows: [
    ['Illinois', 1200],
    ['Iowa', 900],
    ['Ohio', 1000],
    ['Texas', 1100],
    ['Utah', 1300],
    ['Maine', 1400],
    ['Nevada', 1500],
    ['Oregon', 1600],
    ['Hawaii', 1900],
  ],
  rowCount: 9,
  truncated: false,
  warnings: [],
};
export function proposedData(): ProposedData {
  return {
    proposal: {
      sql: SQL,
      params: [],
      title: 'Rent by state',
      description: PROPOSAL_STEP.sentence,
      dataset: DATASET.ref,
    },
    result: structuredClone(RESULT),
    imported: importedFromResult(RESULT),
    dataset: DATASET,
  };
}

/** An OpenAI-compatible SSE turn, with the same public wire format as the recordings. */
export function modelTools(calls: { name: string; input: unknown }[]): Response {
  const frame = (delta: unknown, finish_reason: string | null) =>
    `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
  return sseResponse(
    [
      frame(
        {
          role: 'assistant',
          tool_calls: calls.map(({ name, input }, index) => ({
            index,
            id: `call-${index}`,
            type: 'function',
            function: { name, arguments: JSON.stringify(input) },
          })),
        },
        null,
      ),
      frame({}, 'tool_calls'),
      'data: [DONE]\n\n',
    ],
    200,
  );
}
export function modelText(text = 'The data plan is ready.'): Response {
  return sseResponse(
    [
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] })}\n\n`,
      'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n',
      'data: [DONE]\n\n',
    ],
    200,
  );
}
export interface ModelBody {
  messages: { role: string; content?: unknown; tool_calls?: unknown[] }[];
  tools: { function: { name: string } }[];
}
export type ModelAnswer = (body: ModelBody, signal: AbortSignal) => Response | Promise<Response>;
/** Only intercepts the custom model endpoint; composes with stubOpenData in either order. */
export function stubFindDataModel(answers: ModelAnswer[]) {
  const original = globalThis.fetch;
  const bodies: ModelBody[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (!request.url.startsWith(MODEL_BASE)) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    const body: ModelBody = await request.json();
    bodies.push(body);
    const answer = answers[bodies.length - 1];
    if (!answer) throw new Error(`Unexpected model turn ${bodies.length}: ${JSON.stringify(body)}`);
    return answer(body, request.signal);
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return { bodies };
}
export function proposalAnswers(): ModelAnswer[] {
  return [
    () =>
      modelTools([
        {
          name: 'preview_query',
          input: { sql: PREVIEW_SQL, params: [], description: PREVIEW_STEP.sentence },
        },
      ]),
    () => modelTools([{ name: 'propose_data', input: proposedData().proposal }]),
    () => modelText(),
  ];
}
/** Sets credentials through the vault, including cleanup of its session-memory entries. */
export async function findDataKeys({ openData = true, model = true } = {}): Promise<void> {
  await forgetKey('custom');
  await forgetOpenDataKey();
  if (openData) await keepOpenDataKey(OD_KEY, { remember: false });
  if (model) await keepKey('custom', 'model-test-key', { remember: false, baseUrl: MODEL_BASE });
  onTestFinished(async () => {
    await forgetKey('custom');
    await forgetOpenDataKey();
  });
}

interface SessionScreen {
  editor: EditorApi;
  view: AssistantView;
  session: AssistantSession;
}
function SessionProbe({ ready }: { ready(value: SessionScreen): void }) {
  const editor = useEditor();
  const { view, session } = useAssistant();
  useEffect(() => ready({ editor, view, session }), [editor, view, session, ready]);
  return <p>Find-data session ready</p>;
}
/** Like the existing useAssistant integration harness: real provider, editor, IndexedDB and locks. */
export async function renderFindDataSession({
  flagged = true,
  project = pendingTableProject(DATASET.name),
}: {
  flagged?: boolean;
  project?: StudioProject;
} = {}) {
  await cleanup();
  await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB)]);
  localStorage.clear();
  const { store } = await openStore();
  async function seed(next: StudioProject) {
    const meta = recordFor(next, null, Date.now());
    await store.put({ meta, body: serializeProject(next) });
    return meta.id;
  }
  const id = await seed(project);
  let current: SessionScreen | undefined;
  const ready = (value: SessionScreen) => {
    current = value;
  };
  const screen = (chartId: string) => (
    <StoreProvider>
      <EditorProvider key={chartId} chartId={chartId} route={{ name: 'data' }}>
        <SessionProbe ready={ready} />
      </EditorProvider>
    </StoreProvider>
  );
  history.replaceState(
    flagged ? { [FIND_DATA_STATE_KEY]: FIND_REQUEST, unrelated: 'preserved' } : null,
    '',
    chartHash(id, { name: 'data' }),
  );
  const rendered = await render(screen(id));
  const read = () => {
    if (!current) throw new Error('The real editor session has not mounted.');
    return current;
  };
  await expect
    .element(rendered.getByText('Find-data session ready', { exact: true }))
    .toBeVisible();
  await expect.poll(() => read().view.restoring).toBe(false);
  onTestFinished(async () => {
    await cleanup();
    await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB)]);
    localStorage.clear();
    history.replaceState(null, '', location.pathname);
  });
  return {
    ...rendered,
    read,
    project,
    id,
    store,
    async reopen() {
      await rendered.rerender(<p>Chart closed</p>);
      current = undefined;
      await rendered.rerender(screen(id));
      await expect
        .element(rendered.getByText('Find-data session ready', { exact: true }))
        .toBeVisible();
      await expect.poll(() => read().view.restoring).toBe(false);
    },
    async switchChart(next: StudioProject) {
      const nextId = await seed(next);
      history.replaceState(null, '', chartHash(nextId, { name: 'data' }));
      await rendered.rerender(screen(nextId));
      await expect.poll(() => read().editor.chartId).toBe(nextId);
    },
  };
}

/** Starts at the actual discovery card, so the app sets history.state after changing the hash. */
export async function buildFindDataChart() {
  const { renderStudio } = await import('./studio');
  const studio = await renderStudio({ hash: '#/new', viewport: { width: 1440, height: 900 } });
  await studio.getByRole('textbox', { name: 'Search public data', exact: true }).fill(QUESTION);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await studio
    .getByRole('button', { name: 'Build a chart with the assistant', exact: true })
    .click();
  await expect
    .element(studio.getByRole('button', { name: `${DATASET.name}, document menu`, exact: true }))
    .toBeVisible();
  return studio;
}
