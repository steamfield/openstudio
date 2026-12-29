/** Checks the chart, history and transcript on both sides of a color review. */
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { afterEach, expect, it } from 'vitest';
import { accountsServer } from '../test/local-server';
import { modelText, modelTools, stubCustomModel } from '../test/network/models';
import { enableAssistant } from '../test/organization-assistant';
import { renderStudio } from '../test/studio';
import { connectedSession, liveEditorDeps, sentBody } from './assistant-session.test-support';
import { connected } from './conversation.test-support';
import { forgetKey } from './keys/vault';
import { CHAT, close, open, send } from './organization.test-support';

afterEach(async () => {
  await forgetKey('custom');
});

const sales = chartProject('bar', {
  refine: 0,
  table: dataTable(
    [
      { Region: 'North', Sales: 100 },
      { Region: 'South', Sales: 90 },
      { Region: 'East', Sales: 60 },
      { Region: 'West', Sales: 12 },
    ],
    { roles: { labels: ['Region'], values: ['Sales'] } },
  ),
});
const income = chartProject('bar', {
  refine: 0,
  table: dataTable(
    [
      { state: 'Massachusetts', income: 104828 },
      { state: 'New Jersey', income: 104294 },
      { state: 'Maryland', income: 102905 },
      { state: 'Hawaii', income: 100745 },
      { state: 'California', income: 100149 },
    ],
    { roles: { labels: ['state'], values: ['income'] } },
  ),
  edits: [{ name: 'labels.setFormat', input: { format: ',.0f', prefix: '$' } }],
});
const highlight = (name: string) => ({
  name: 'colors_setHighlight',
  input: { values: [name], preserveOthers: true },
});
const request = 'Make just South orange. Leave everything else unchanged.';

async function ask(project: typeof sales, words: string, name: string) {
  const studio = await connected(
    [() => modelTools([highlight(name)]), () => modelText('Done.')],
    project,
  );
  await studio.request.fill(words);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  const undo = studio.getByRole('main', { name: 'Canvas' }).getByRole('button', { name: 'Undo' });
  return { ...studio, undo };
}

it('Cancel leaves the regional chart untouched even if Highlight claims to preserve other colors', async () => {
  const studio = await ask(sales, request, 'South');
  await expect
    .element(studio.log)
    .toHaveTextContent(`${request}Highlight SouthThis will mute the other bars.ApplyCancel`);
  await expect.element(studio.undo).toBeDisabled();
  await studio.log.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(studio.log).toHaveTextContent(`${request}Canceled. Nothing changed.`);
  await expect.element(studio.undo).toBeDisabled();
});

it('the top state waits for Apply and records the reviewed change as one undoable edit', async () => {
  const words = 'Make the top state stand out. Do not change the other colors. Keep dollar labels.';
  const studio = await ask(income, words, 'Massachusetts');
  await expect
    .element(studio.log)
    .toHaveTextContent(`${words}Highlight MassachusettsThis will mute the other bars.ApplyCancel`);
  await expect.element(studio.undo).toBeDisabled();
  await studio.log.getByRole('button', { name: 'Apply' }).click();
  await expect
    .element(studio.undo)
    .toHaveAccessibleDescription('Assistant: Highlight Massachusetts');
  await expect
    .element(studio.log)
    .toHaveTextContent(`${words}Changed 1 setting.Highlight MassachusettsAppliedUndo`);
  await studio.log.getByRole('button', { name: 'Undo' }).click();
  await expect.element(studio.undo).toBeDisabled();
});

it('a direct instruction to mute others highlights immediately', async () => {
  const words = 'Highlight South and mute the others';
  const studio = await ask(sales, words, 'South');
  await expect.element(studio.log).toHaveTextContent(`${words}Done.Highlight SouthAppliedUndo`);
  await expect.element(studio.undo).toHaveAccessibleDescription('Assistant: Highlight South');
});

async function review(calls = [highlight('South')] as { name: string; input: unknown }[]) {
  const harness = liveEditorDeps(sales);
  const { bodies } = stubCustomModel([() => modelTools(calls), () => modelText('Done.')]);
  const session = await connectedSession(harness);
  session.send(request);
  await expect.poll(() => session.view().running).toBe(false);
  expect(session.view().proposedEdit).toBeDefined();
  expect(bodies).toHaveLength(1);
  return { harness, session };
}

it('the first risky category color in a batch pauses the remaining calls', async () => {
  const { harness, session } = await review([
    { name: 'colors_setSeriesColor', input: { ref: 'series:South', color: '#f80' } },
    highlight('North'),
  ]);
  expect(harness.state().history).toEqual({ past: [], present: sales, future: [] });
  session.resolveProposedEdit(true);
  expect(harness.state().history.past).toEqual([
    { project: sales, label: 'Assistant: Set the South bar color to #ff8800' },
  ]);
});

it('a changed chart refuses the pending edit without replacing the manual change', async () => {
  const { harness, session } = await review();
  harness.commands.apply({ name: 'text.set', input: { key: 'title', text: 'Manual' } });
  const before = harness.state().history;
  session.resolveProposedEdit(true);
  expect(harness.state().history).toBe(before);
  expect(session.view().transcript.entries.at(-1)).toMatchObject({
    changes: [],
    error: 'The chart changed. Ask for the color change again.',
  });
});

it('a new selection invalidates a pending edit', async () => {
  const { harness, session } = await review();
  harness.dispatch({ type: 'partSelected', part: { kind: 'chrome', key: 'title' } });
  session.resolveProposedEdit(true);
  expect(harness.state().history).toEqual({ past: [], present: sales, future: [] });
  expect(session.view().transcript.entries.at(-1)).toMatchObject({
    changes: [],
    error: 'The selection changed. Ask for the color change again.',
  });
});

it('a viewer cannot apply the waiting edit', async () => {
  const { harness, session } = await review();
  harness.dispatch({ type: 'chartLockLost' });
  session.resolveProposedEdit(true);
  expect(harness.state().history).toEqual({ past: [], present: sales, future: [] });
  expect(session.view().transcript.entries.at(-1)).toMatchObject({
    changes: [],
    error: 'This chart is open in another tab. Take over to edit here.',
  });
});

it('switching the model retires the waiting edit', async () => {
  const { harness, session } = await review();
  session.chooseModel('new-model');
  session.resolveProposedEdit(true);
  expect(session.view().proposedEdit).toBeUndefined();
  expect(harness.state().history).toEqual({ past: [], present: sales, future: [] });
});

it('applying after an earlier tool group closed never offers Undo for only part of the reply', async () => {
  const { harness, session } = await review([
    { name: 'text_set', input: { key: 'title', text: 'Regional sales' } },
    highlight('South'),
  ]);
  session.resolveProposedEdit(true);
  expect(harness.state().history.past.map(({ label }) => label)).toEqual([
    'Assistant: Set the title to “Regional sales”',
    'Assistant: Highlight South',
  ]);
  const id = session.view().transcript.entries.at(-1)?.id ?? '';
  expect(session.view().replyStatus?.get(id)).toEqual({
    kind: 'applied',
    text: 'A later or concurrent edit prevents a safe whole-reply Undo.',
  });
  expect(session.undo(id)).toBe(false);
});

it('an exact category edit that preserves the other bars runs immediately', async () => {
  const harness = liveEditorDeps(sales);
  stubCustomModel([
    () =>
      modelTools([
        {
          name: 'colors_setSeriesColor',
          input: { ref: 'series:South', color: '#f80', preserveOthers: true },
        },
      ]),
    () => modelText('Done.'),
  ]);
  const session = await connectedSession(harness);
  session.send(request);
  await expect.poll(() => session.view().running).toBe(false);
  expect(session.view().proposedEdit).toBeUndefined();
  expect(harness.state().history.past).toEqual([
    { project: sales, label: 'Assistant: Set the South bar color to #ff8800' },
  ]);
});

it('a candidate highlight changes the chart only when the visible suggestion is picked', async () => {
  const harness = liveEditorDeps(sales);
  stubCustomModel([
    () =>
      modelTools([
        {
          name: 'start_candidate',
          input: { title: 'Regional sales', caption: 'South highlighted' },
        },
        highlight('South'),
      ]),
    () => modelText('Ready.'),
  ]);
  const session = await connectedSession(harness);
  session.suggestCharts('Compare regions');
  await expect.poll(() => session.view().candidates?.running).toBe(false);
  expect(session.view().proposedEdit).toBeUndefined();
  expect(harness.state().history).toEqual({ past: [], present: sales, future: [] });
  expect(session.pickCandidate(0)).toBe(true);
  expect(harness.state().history.past).toEqual([
    { project: sales, label: 'Assistant: Regional sales' },
  ]);
});

it('canceling review after Undo keeps the earlier change undone in the next request', async () => {
  const { harness, session } = await review([
    { name: 'text_set', input: { key: 'title', text: 'Regional sales' } },
    highlight('South'),
  ]);
  harness.dispatch({ type: 'undone' });
  session.editorChanged();
  const history = harness.state().history;
  session.resolveProposedEdit(false);
  expect(harness.state().history).toBe(history);
  expect(sentBody(session.preview('What changed?')).messages.at(-2)).toEqual({
    role: 'assistant',
    content:
      '[This reply ended before it finished: Color change canceled. These changes were applied, then the author undid them: Set the title to “Regional sales”.]',
  });
});

it('reopening a served library panel keeps the same model’s waiting color edit undoable', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server);
  const studio = await renderStudio({ project: sales });
  const frames = await modelTools([highlight('South')]).text();
  await server.provider.queue(CHAT, { frames: [frames] });
  const log = (await open(studio)).getByRole('log');
  await send(studio, request);
  const apply = log.getByRole('button', { name: 'Apply', exact: true });
  await expect.element(apply).toBeEnabled();
  const undo = studio.getByRole('main', { name: 'Canvas' }).getByRole('button', { name: 'Undo' });
  await expect.element(undo).toBeDisabled();
  await close(studio);
  await open(studio);
  await apply.click();
  await expect
    .element(log)
    .toHaveTextContent(`${request}Changed 1 setting.Highlight SouthAppliedUndo`);
  await expect.element(undo).toHaveAccessibleDescription('Assistant: Highlight South');
  await undo.click();
  await expect.element(undo).toBeDisabled();
});
