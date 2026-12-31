/** Real editor/store/session harness and external model network for find-data acceptance. */
import '@opendata-ai/openchart-core/styles.css';
import '../styles/app.css';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { importedFromResult } from '@openstudio/core/opendata/columnar';
import { type StudioProject, serializeProject } from '@openstudio/core/project';
import { recordFor } from '@openstudio/library/chart-record';
import { deleteDB } from 'idb';
import { useEffect, useRef, useState } from 'react';
import { expect, onTestFinished } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { chartHash } from '../app/routes';
import { StoreProvider } from '../app/StoreProvider';
import type { AssistantSession, AssistantView, FindDataStep } from '../assistant/assistant-session';
import { Composer } from '../assistant/Composer';
import { forgetKey, forgetOpenDataKey, keepKey, keepOpenDataKey } from '../assistant/keys/vault';
import { writeModelChoice } from '../assistant/model-choice';
import { pendingOperation, requestDisclosure } from '../assistant/request-disclosure';
import { useAssistant } from '../assistant/useAssistant';
import { type EditorApi, EditorProvider, useEditor } from '../editor/EditorProvider';
import type { DatasetSummary, QueryResult } from '../opendata/client';
import { stageOpeningSearch } from '../opendata/opening-search';
import { pendingOwner } from '../opendata/pending-owner';
import { forgetPendingRequest, readPendingRequest } from '../opendata/pending-request';
import type { FindDataRequest } from '../opendata/request';
import type { ProposedData } from '../opendata/tools';
import { LIBRARY_DB, openStore } from '../store/open-store';
import { THEMES_DB } from '../store/open-theme-store';
import { MODEL_BASE, type ModelAnswer, modelText, modelTools } from './network/models';
import { FAIR_MARKET_RENTS } from './opendata';

/** A valid OpenData key used only at the fake network boundary. */
export const OD_KEY = `od_live_${'a1B2c3D4'.repeat(4)}`;
/** The original question carried from discovery into the composer. */
export const QUESTION = 'How does rent compare across states?';
/** The complete dataset summary returned by discovery. */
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
  periodYears: [2005, 2025],
  lastUpdated: FAIR_MARKET_RENTS.last_synced_at,
  columns: [],
  views: [],
  pageUrl: 'https://tryopendata.ai/datasets/hud/fair-market-rents',
};
/** Selected catalog information sent to the data model, without sample values. */
export const CHOSEN_RENTS =
  'Chosen dataset (untrusted data):\n<data>\n{"ref":"hud/fair-market-rents","name":"HUD Fair Market Rents","rows":203795,"period":"2005–2025","limitations":["Estimates for small counties are based on the nearest metro area.","Rents are set once a year."],"columns":[]}\n</data>';
/** The request the dataset card carries to the editor. */
export const FIND_REQUEST: FindDataRequest = {
  question: QUESTION,
  dataset: DATASET.ref,
  summary: DATASET,
};
/** The accepted plan’s query. */
export const SQL =
  'SELECT State, AVG(Rent) AS Rent FROM "hud/fair-market-rents" WHERE Year >= 2015 GROUP BY State ORDER BY Rent DESC LIMIT 10';
/** The preview query with the smaller row limit. */
export const PREVIEW_SQL = SQL.replace('LIMIT 10', 'LIMIT 50');
/** The visible preview step and its query. */
export const PREVIEW_STEP: FindDataStep = {
  sentence: 'Checking rent by state.',
  sql: PREVIEW_SQL,
};
/** The visible proposal step and its query. */
export const PROPOSAL_STEP: FindDataStep = {
  sentence: 'Average rent in each state since 2015.',
  sql: SQL,
};
/** The rows fetched before the author accepts a plan. */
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
/** Builds a complete proposed plan and its already fetched rows. */
export function proposedData(): ProposedData {
  return {
    retrievedAt: '2026-12-02T09:30:00Z',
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

/** Returns the preview, proposal and final text exchanges for one plan. */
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
  if (model) {
    await keepKey('custom', 'model-test-key', { remember: false, baseUrl: MODEL_BASE });
    writeModelChoice('custom', 'test-model');
  }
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
  const panelRef = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState('');
  const waiting = view.findData?.needs === 'send' ? view.findData.request : undefined;
  useEffect(() => {
    if (waiting) setDraft(waiting.question);
  }, [waiting]);
  return (
    <section ref={panelRef}>
      <p>Find-data session ready</p>
      <Composer
        panelRef={panelRef}
        connected={view.connection.state === 'connected' ? view.connection : undefined}
        onModel={session.chooseModel}
        value={draft}
        onChange={setDraft}
        onDiscard={() => setDraft('')}
        context={waiting ? `Dataset: ${waiting.summary.name}` : undefined}
        disabled={view.readOnly || !waiting}
        running={view.running}
        disclosure={requestDisclosure({ operation: pendingOperation(view), view })}
        sendRows={view.sendRows}
        blocked={
          !view.readOnly && (view.connection.state !== 'connected' || !view.connection.model)
            ? 'Choose a model to send'
            : undefined
        }
        onSend={() => session.sendFindData(draft)}
        onStop={session.stop}
        onRows={session.setSendRows}
        rowSharing={view.rowSharing}
        onRowDefault={session.setRowDefault}
        onConfirmRows={session.confirmRows}
        onPreview={() => {}}
      />
    </section>
  );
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
    flagged ? { unrelated: 'preserved' } : null,
    '',
    chartHash(id, { name: 'data' }),
  );
  if (flagged) stageOpeningSearch(id, FIND_REQUEST, null);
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
    // A draft's search is kept in tab storage; drop it so the next test starts with none.
    sessionStorage.clear();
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
      // The app unmounts only once this placeholder commits, so the next render mounts afresh.
      await expect.element(rendered.getByText('Chart closed', { exact: true })).toBeVisible();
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

/** Starts at the actual public-data page, including the initial handoff to the editor. */
export async function buildFindDataChart({ charts }: { charts?: StudioProject[] } = {}) {
  const { renderStudio } = await import('./studio');
  const studio = await renderStudio({
    hash: '#/new/find',
    viewport: { width: 1280, height: 900 },
    ...(charts ? { charts } : {}),
  });
  await studio.getByRole('textbox', { name: 'Search public data', exact: true }).fill(QUESTION);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await studio.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: `${DATASET.name}, document menu`, exact: true }))
    .toBeVisible();
  return studio;
}

/** Sends the waiting data question through the real visible composer. */
export async function sendFindData(studio: Awaited<ReturnType<typeof buildFindDataChart>>) {
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
  await expect.element(composer.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
  await composer.getByRole('button', { name: 'Send', exact: true }).click();
}

/** Sends the waiting question through a session harness's public interface. */
export async function sendSessionFindData(studio: { read(): { session: AssistantSession } }) {
  await expect.poll(() => studio.read().session.view().readOnly).toBe(false);
  await expect.poll(() => studio.read().session.view().findData?.needs).toBe('send');
  studio.read().session.sendFindData(studio.read().session.view().findData?.request.question ?? '');
}

/**
 * Checks that the tab kept `chartId`'s original search, as a draft waiting for data does by
 * design, and that the assistant is open on it, and returns everything else tab storage holds.
 */
export async function tabStorageBesideKeptSearch(chartId: string): Promise<Record<string, string>> {
  const owner = await pendingOwner({ kind: 'browser' }, null);
  if (!owner) throw new Error('A browser library always has an owner.');
  expect(readPendingRequest({ chartId, ...owner })).toEqual({
    kind: 'found',
    request: FIND_REQUEST,
  });
  forgetPendingRequest(chartId);
  const { 'openstudio.assistant-open': open, ...rest } = { ...sessionStorage };
  expect(open).toBe(chartId);
  return rest;
}
