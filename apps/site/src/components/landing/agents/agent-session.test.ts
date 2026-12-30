// @vitest-environment node
/**
 * The agents demo's session, built the way the page builds it: every turn's chart
 * is what core's real operations make from the stored OpenData rows, every Undo
 * label is the editor's own, and the assistant only calls operations it is given.
 */
import { compile, stateAt } from '@steamfield/ui/sequencer';
import { describe, expect, it } from 'vitest';
import { AGENTS_SQL, agentsResult, findDataTurn, titleTurn } from '../../../landing/agents';
import { OPENDATA_SOURCE, worldEnergyShare } from '../../../landing/opendata';
import {
  assistantToolName,
  importedResult,
  pendingChart,
  WONT_EXPOSE,
} from '../../../lib/studio-agents';
import {
  demoContext,
  type OperationCall,
  runOperation,
  type StudioProject,
} from '../../../lib/studio-demo';
import { buildAgentSession, type SessionTurn } from './agent-session';
import { changeInView } from './session-view';
import { AGENTS_TIMING } from './transcript-parts';

const TITLE = 'Renewables grew from 10% to 14.8% of the world’s energy';
const DATASET_PAGE = 'https://tryopendata.ai/datasets/eia/electricity-generation';

/** The turns as the plan lists them: who acts, the calls, and the Undo label each leaves. */
const LISTED: { by: SessionTurn['by']; calls: OperationCall[]; undo: string }[] = [
  {
    by: 'reader',
    calls: [
      {
        name: 'data.importOpenData',
        input: {
          imported: importedResult(agentsResult),
          mapping: {},
          origin: {
            kind: 'opendata',
            title: 'World energy mix, 2015 to 2024',
            datasets: ['eia/electricity-generation'],
            sql: AGENTS_SQL,
            params: [],
            retrievedAt: '2026-12-03T00:00:00.000Z',
            url: DATASET_PAGE,
          },
          // With no agency from a search, the editor credits the provider in capitals.
          credit: { text: 'EIA', href: DATASET_PAGE },
        },
      },
    ],
    undo: 'Use OpenData data',
  },
  {
    by: 'reader',
    calls: [
      {
        name: 'chartType.choose',
        input: {
          type: 'line',
          assignment: { labels: ['year'], values: ['share'], groupBy: ['source'] },
        },
      },
    ],
    undo: 'Assistant: Each source as a line',
  },
  {
    by: 'assistant',
    calls: [
      {
        name: 'annotation.add',
        input: {
          draft: {
            kind: 'range',
            axis: 'x',
            x: '',
            y: '',
            start: '2020',
            end: '2021',
            text: 'Pandemic',
          },
        },
      },
    ],
    undo: 'Assistant: Add the range “Pandemic”',
  },
  {
    by: 'assistant',
    calls: [{ name: 'colors.setHighlight', input: { values: ['Renewables'] } }],
    undo: 'Assistant: Highlight Renewables',
  },
  {
    by: 'assistant',
    calls: [
      { name: 'text.set', input: { key: 'title', text: TITLE } },
      { name: 'text.set', input: { key: 'source', text: OPENDATA_SOURCE } },
    ],
    undo: `Assistant: Set the title to “${TITLE}”`,
  },
];

/** Runs the listed turns from the empty search chart, one call after another. */
function playListed(): SessionTurn[] {
  const context = demoContext('agents', () => Date.parse(findDataTurn.retrievedAt));
  let project: StudioProject = pendingChart(findDataTurn.proposal.title);
  return LISTED.map(({ by, calls, undo }) => {
    for (const call of calls) {
      const result = runOperation(project, call, context);
      if (!result.ok) throw new Error(`${call.name} refused: ${result.message}`);
      project = result.project;
    }
    return { by, calls, end: { project, undo } };
  });
}

const session = buildAgentSession();

describe('the agents session', () => {
  it('leaves each turn on the project its listed operations make, with the exact Undo labels', () => {
    expect(session.turns).toEqual(playListed());
  });

  it('imports the stored OpenData rows with their years read as dates', () => {
    const imported = session.turns[0]?.end.project.source.map(({ year, source, share }) => ({
      year,
      source,
      share,
    }));
    expect(imported).toEqual(worldEnergyShare.map((row) => ({ ...row, year: String(row.year) })));
  });

  it('gives the assistant only operations it may call, and leaves the import and the pick to the reader', () => {
    const [imported, picked, ...assistant] = session.turns;
    expect(
      [imported, picked].map((turn) => [turn?.by, turn?.calls.map(({ name }) => name)]),
    ).toEqual([
      ['reader', ['data.importOpenData']],
      ['reader', ['chartType.choose']],
    ]);
    expect(assistant.map(({ by }) => by)).toEqual(['assistant', 'assistant', 'assistant']);
    const assistantOperations = assistant.flatMap(({ calls }) => calls.map(({ name }) => name));
    expect(assistantOperations.filter((name) => WONT_EXPOSE.includes(name))).toEqual([]);
    // The transcript names each assistant change by the tool the model calls.
    const changeTools = session.script.steps.flatMap((step, index) =>
      step.kind === 'tool-call' && session.changes.has(index) ? [step.name] : [],
    );
    expect(changeTools).toEqual([
      'use_data',
      'pick_chart',
      ...assistantOperations.map((name) => assistantToolName(name)),
    ]);
  });

  it('offers each suggestion as its own candidate before the reader picks the first', () => {
    const turn2 = session.script.steps.slice(
      session.script.steps.findIndex(
        (step) => step.kind === 'user' && step.text === 'Suggest a chart for this.',
      ),
    );
    const steps = turn2.slice(
      0,
      turn2.findIndex((step, index) => index > 0 && step.kind === 'user'),
    );
    expect(
      steps.map((step) =>
        step.kind === 'tool-call' ? [step.name, step.args, step.output] : [step.kind],
      ),
    ).toEqual([
      ['user'],
      ['start_candidate', 'Each source as a line', ['How each share moved']],
      ['start_candidate', 'The mix as a stacked area', ['How the whole mix splits']],
      ['agent-text'],
      ['pick_chart', 'Each source as a line', undefined],
    ]);
  });

  it('counts the plan’s rows, sources and years from the stored rows', () => {
    expect(findDataTurn.reply).toBe('The plan has 50 rows: 5 sources over 10 years.');
  });

  it('titles the chart with the change the rows show', () => {
    const share = (year: number) =>
      worldEnergyShare.find((row) => row.year === year && row.source === 'Renewables')?.share;
    expect(titleTurn.title).toBe(
      `Renewables grew from ${share(2015)}% to ${share(2024)}% of the world’s energy`,
    );
  });

  it('shows the state of the turn the view is in, and the earlier one after a jump back', () => {
    const timeline = compile(session.script, { timing: AGENTS_TIMING });
    const atTurnEnd = (turn: number) =>
      changeInView(session, stateAt(timeline, { ms: timeline.turnEnds[turn] ?? 0 }));
    expect(changeInView(session, stateAt(timeline, { ms: 0 }))).toBeNull();
    expect([0, 1, 2, 3, 4].map(atTurnEnd)).toEqual(session.turns.map(({ end }) => end));
    // Turn 3 has started (its request is typed) but its change has not run yet.
    const turn3Start = timeline.turnStarts[2] ?? 0;
    expect(changeInView(session, stateAt(timeline, { ms: turn3Start + 1 }))).toEqual(
      session.turns[1]?.end,
    );
  });
});
