/** Checks the chart, history and transcript on both sides of a color review. */
import { chartOf } from '@openstudio/core/spec-kind';
import { applyOk } from '@openstudio/core/test/fixtures/operation-assertions';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { afterEach, expect, it } from 'vitest';
import { accountsServer } from '../test/local-server';
import { modelText, modelTools, stubCustomModel } from '../test/network/models';
import { savedProject } from '../test/opened-chart-id';
import { enableAssistant } from '../test/organization-assistant';
import { renderStudio } from '../test/studio';
import { preview } from '../test/visualize-step';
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
  await expect
    .element(studio.log)
    .toHaveTextContent(
      `${request}Skipped “Highlight South” and the rest of the request. Nothing changed.`,
    );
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
    .toHaveTextContent(`${words}Done.Highlight MassachusettsAppliedUndo`);
  await studio.log.getByRole('button', { name: 'Undo' }).click();
  await expect.element(studio.undo).toBeDisabled();
});

const orange = {
  name: 'colors_setHighlight',
  input: { values: ['Massachusetts'], color: '#ff8800' },
};
const words = 'Highlight Massachusetts in orange.';

async function reviewIncome(calls: Parameters<typeof modelTools>[0], expected: string) {
  const project = applyOk(income, 'colors.setByValue', { scheme: 'blue' }).project;
  const studio = await connected(
    [() => modelTools(calls), () => modelTools(calls), () => modelText('Done.')],
    project,
  );
  const before = await savedProject();
  const undo = studio.getByRole('main', { name: 'Canvas' }).getByRole('button', { name: 'Undo' });
  async function propose() {
    await studio.request.fill(words);
    await studio.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.element(studio.log.getByText(expected, { exact: true })).toBeVisible();
    await expect.element(undo).toBeDisabled();
    expect(await savedProject()).toEqual(before);
  }
  await propose();
  await studio.log.getByRole('button', { name: 'Cancel' }).click();
  await expect
    .element(studio.log.getByText(/Skipped “.+” and the rest of the request. Nothing changed./))
    .toBeVisible();
  await expect.element(undo).toBeDisabled();
  expect(await savedProject()).toEqual(before);
  return { ...studio, undo, before, propose };
}

it('a value-colored chart keeps its scale until Apply and restores it after one Undo', async () => {
  const studio = await reviewIncome(
    [orange],
    'This will remove the value colors and mute the other bars.',
  );
  // Repeat on the same chart so a canceled proposal cannot affect the approved edit.
  await studio.propose();
  await studio.log.getByRole('button', { name: 'Apply' }).click();
  await expect
    .element(studio.undo)
    .toHaveAccessibleDescription('Assistant: Highlight Massachusetts in #ff8800');
  await expect.element(studio.log.getByText('Applied', { exact: true })).toBeVisible();
  const bar = preview(studio).getByLabelText(/^Massachusetts, Massachusetts:/);
  await expect.element(bar).toBeVisible();
  await expect
    .poll(() => bar.element().getElementsByTagName('path')[0]?.getAttribute('fill'))
    .toBe('#ff8800');
  await expect
    .poll(async () => chartOf((await savedProject()).spec)?.encoding.color)
    .toEqual({
      field: 'state',
      type: 'nominal',
      legend: null,
      highlight: ['Massachusetts'],
      scale: {
        domain: ['Massachusetts', 'New Jersey', 'Maryland', 'Hawaii', 'California'],
        range: ['#ff8800', '#be0600', '#00a282', '#d447d2', '#c08400'],
      },
    });
  await studio.log.getByRole('button', { name: 'Undo' }).click();
  await expect.element(studio.undo).toBeDisabled();
  await expect.poll(savedProject).toEqual(studio.before);
});

it('a preparatory color field waits before replacing the value scale', async () => {
  await reviewIncome(
    [{ name: 'colors_setField', input: { field: 'state' } }, orange],
    'This will remove the value colors.',
  );
});

it('a title with the wrong sign leaves the chart untouched until the model corrects it', async () => {
  const set = (text: string) => modelTools([{ name: 'text_set', input: { key: 'title', text } }]);
  const studio = await connected(
    [
      () => set('Sales were -90'),
      () => set('Sales were -90'),
      () => set('Sales were 90'),
      () => modelText('Corrected.'),
    ],
    sales,
  );
  await studio.request.fill('Title the chart with southern sales');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await expect
    .element(studio.getByRole('main', { name: 'Canvas' }).getByRole('button', { name: 'Undo' }))
    .toBeDisabled();
  await studio.log.getByRole('button', { name: 'Details' }).click();
  await expect.element(studio.log.getByText(/The figure “-90” is not supported/)).toBeVisible();
  await studio.log.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.element(preview(studio).getByText('Sales were 90', { exact: true })).toBeVisible();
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
  await expect.poll(() => session.view().proposedEdit).toBeDefined();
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
  await expect.poll(() => session.view().proposedEdit?.label).toBe('Highlight North');
  session.resolveProposedEdit(false);
  await expect.poll(() => session.view().running).toBe(false);
  expect(harness.state().history.past).toEqual([
    { project: sales, label: 'Assistant: Set the South bar color to #ff8800' },
  ]);
});

it('a changed chart refuses the pending edit without replacing the manual change', async () => {
  const { harness, session } = await review();
  harness.commands.apply({ name: 'text.set', input: { key: 'title', text: 'Manual' } });
  const before = harness.state().history;
  session.resolveProposedEdit(true);
  await expect.poll(() => session.view().running).toBe(false);
  expect(harness.state().history).toBe(before);
  expect(session.view().transcript.entries.at(-1)).toMatchObject({
    changes: [],
    error: 'The chart changed. Ask for the color change again.',
  });
});

it('a new selection keeps a pending highlight on the named bar', async () => {
  const project = applyOk(sales, 'text.set', { key: 'title', text: 'Regional sales' }).project;
  const studio = await ask(project, request, 'South');
  await expect.element(studio.log.getByRole('button', { name: 'Apply' })).toBeVisible();
  await preview(studio).getByText('Regional sales', { exact: true }).click();
  await expect.element(studio.request).toHaveAccessibleDescription('Selected: the title');
  await expect
    .element(studio.log)
    .toHaveTextContent(`${request}Highlight SouthThis will mute the other bars.ApplyCancel`);
  await studio.log.getByRole('button', { name: 'Apply' }).click();
  await expect.element(studio.log).toHaveTextContent(`${request}Done.Highlight SouthAppliedUndo`);
  await expect.element(studio.undo).toHaveAccessibleDescription('Assistant: Highlight South');
  await expect
    .poll(savedProject)
    .toEqual(applyOk(project, 'colors.setHighlight', highlight('South').input).project);
  await studio.undo.click();
  await expect.element(studio.undo).toBeDisabled();
  await expect.poll(savedProject).toEqual(project);
});

it('a viewer cannot apply the waiting edit', async () => {
  const { harness, session } = await review();
  harness.dispatch({ type: 'chartLockLost' });
  session.resolveProposedEdit(true);
  await expect.poll(() => session.view().running).toBe(false);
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
  await expect.poll(() => session.view().running).toBe(false);
  expect(session.view().proposedEdit).toBeUndefined();
  expect(harness.state().history).toEqual({ past: [], present: sales, future: [] });
});

const titleAndHighlight = [
  { name: 'text_set', input: { key: 'title', text: 'Regional sales' } },
  highlight('South'),
];

it('applying a review extends the earlier edit into one whole-reply Undo', async () => {
  const { harness, session } = await review(titleAndHighlight);
  session.resolveProposedEdit(true);
  await expect.poll(() => session.view().running).toBe(false);
  expect(harness.state().history.past).toEqual([
    { project: sales, label: 'Assistant: Set the title to “Regional sales”' },
  ]);
  expect(harness.state().history.group).toBeUndefined();
  const id = session.view().transcript.entries.at(-1)?.id ?? '';
  expect(session.view().replyStatus?.get(id)).toEqual({
    kind: 'applied',
    text: 'Applied',
    action: 'undo',
  });
  expect(session.undo(id)).toBe(true);
  expect(harness.state().history.present).toEqual(sales);
});

it('a review applied after Undo and Redo still joins the earlier edit in one Undo', async () => {
  const { harness, session } = await review(titleAndHighlight);
  harness.dispatch({ type: 'undone' });
  session.editorChanged();
  harness.dispatch({ type: 'redone' });
  session.editorChanged();
  session.resolveProposedEdit(true);
  await expect.poll(() => session.view().running).toBe(false);
  expect(harness.state().history.past).toEqual([
    { project: sales, label: 'Assistant: Set the title to “Regional sales”' },
  ]);
  expect(harness.state().history.group).toBeUndefined();
  const id = session.view().transcript.entries.at(-1)?.id ?? '';
  expect(session.view().replyStatus?.get(id)).toEqual({
    kind: 'applied',
    text: 'Applied',
    action: 'undo',
  });
  expect(session.undo(id)).toBe(true);
  expect(harness.state().history.present).toEqual(sales);
});

it.each(['cancel', 'switch model'])(
  '%s closes the earlier edit when review is dropped',
  async (action) => {
    const { harness, session } = await review(titleAndHighlight);
    const id = session.view().proposedEdit?.replyId;
    expect(harness.state().history.group).toBe(`assistant:${id}`);
    if (action === 'cancel') session.resolveProposedEdit(false);
    else session.chooseModel('new-model');
    await expect.poll(() => session.view().running).toBe(false);
    expect(harness.state().history.group).toBeUndefined();
    expect(session.view().proposedEdit).toBeUndefined();
  },
);

it('a manual edit during review keeps its own Undo and refuses approval', async () => {
  const { harness, session } = await review(titleAndHighlight);
  const earlier = harness.state().history;
  expect(earlier.group).toBe(`assistant:${session.view().proposedEdit?.replyId}`);
  harness.commands.applyLive(
    { name: 'text.set', input: { key: 'title', text: 'Manual' } },
    'title',
  );
  const manual = harness.state().history;
  expect(manual.group).toBe('title');
  session.resolveProposedEdit(true);
  await expect.poll(() => session.view().running).toBe(false);
  expect(harness.state().history).toBe(manual);
  expect(session.view().transcript.entries.at(-1)).toMatchObject({
    error: 'The chart changed. Ask for the color change again.',
  });
  harness.dispatch({ type: 'undone' });
  expect(harness.state().history.present).toBe(earlier.present);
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
  await expect.poll(() => session.view().running).toBe(false);
  expect(harness.state().history).toBe(history);
  expect(sentBody(session.preview('What changed?')).messages.at(-2)).toEqual({
    role: 'assistant',
    content:
      '[This reply ended before it finished: Skipped “Highlight South” and the rest of the request. These changes were applied, then the author undid them: Set the title to “Regional sales”.]',
  });
});

it('reopening a served library panel keeps the same model’s waiting color edit undoable', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server);
  const studio = await renderStudio({ project: sales });
  const frames = await modelTools([highlight('South')]).text();
  await server.provider.queue(CHAT, { frames: [frames] });
  await server.provider.queue(CHAT, { frames: [await modelText('Done.').text()] });
  const log = (await open(studio)).getByRole('log');
  await send(studio, request);
  const apply = log.getByRole('button', { name: 'Apply', exact: true });
  await expect.element(apply).toBeEnabled();
  const undo = studio.getByRole('main', { name: 'Canvas' }).getByRole('button', { name: 'Undo' });
  await expect.element(undo).toBeDisabled();
  await close(studio);
  await open(studio);
  await apply.click();
  await expect.element(log).toHaveTextContent(`${request}Done.Highlight SouthAppliedUndo`);
  await expect.element(undo).toHaveAccessibleDescription('Assistant: Highlight South');
  await undo.click();
  await expect.element(undo).toBeDisabled();
});

it('withdraws Apply when Undo changes the reviewed chart and restores it on Redo', async () => {
  const studio = await connected([() => modelTools(titleAndHighlight)], sales);
  await send(studio, 'Set the title and highlight South.');
  const apply = studio.log.getByRole('button', { name: 'Apply' });
  await expect.element(apply).toBeEnabled();
  const canvas = studio.getByRole('main', { name: 'Canvas' });
  const undo = canvas.getByRole('button', { name: 'Undo' });
  await expect
    .element(undo)
    .toHaveAccessibleDescription('Assistant: Set the title to “Regional sales”');
  await undo.click();
  const stale = studio.log.getByText('The chart changed. Ask for the color change again.', {
    exact: true,
  });
  await expect.element(stale).toBeVisible();
  await expect.element(apply).not.toBeInTheDocument();
  await canvas.getByRole('button', { name: 'Redo' }).click();
  await expect.element(apply).toBeEnabled();
  await expect.element(stale).not.toBeInTheDocument();
});

it('Apply resumes queued edits and the next round in the same undo step', async () => {
  const harness = liveEditorDeps(sales);
  const { bodies } = stubCustomModel([
    () =>
      modelTools([
        highlight('South'),
        { name: 'text_set', input: { key: 'title', text: 'Regional sales' } },
      ]),
    () => modelTools([{ name: 'text_set', input: { key: 'source', text: 'Survey' } }]),
    () => modelText('Added the source.'),
  ]);
  const session = await connectedSession(harness);
  session.send('Make South stand out, title it Regional sales and credit Survey.');
  await expect.poll(() => session.view().proposedEdit?.label).toBe('Highlight South');
  expect(bodies).toHaveLength(1);
  session.resolveProposedEdit(true);
  await expect.poll(() => session.view().proposedEdit?.label).toBe('Set the source to “Survey”');
  session.resolveProposedEdit(true);
  await expect.poll(() => session.view().running).toBe(false);
  expect(session.view().transcript.entries.at(-1)).toEqual({
    role: 'assistant',
    id: expect.any(String),
    status: 'done',
    text: 'Added the source.',
    changes: [
      { operation: 'colors.setHighlight', label: 'Highlight South' },
      { operation: 'text.set', label: 'Set the title to “Regional sales”', ref: 'chrome:title' },
      { operation: 'text.set', label: 'Set the source to “Survey”', ref: 'chrome:source' },
    ],
  });
  expect(harness.state().history.past).toEqual([
    { project: sales, label: 'Assistant: Highlight South' },
  ]);
  harness.dispatch({ type: 'undone' });
  expect(harness.state().history.present).toEqual(sales);
});

it('a color review continues to the requested source, then one Undo restores both', async () => {
  const studio = await connected(
    [
      () => modelTools([highlight('South')]),
      () => modelTools([{ name: 'text_set', input: { key: 'source', text: 'Survey' } }]),
      () => modelText('Added the source.'),
    ],
    sales,
  );
  const before = await savedProject();
  await send(studio, 'Make South stand out and add the source Survey.');
  const apply = studio.log.getByRole('button', { name: 'Apply' });
  await apply.click();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'Make South stand out and add the source Survey.Highlight SouthSet the source to “Survey”ApplyCancel',
    );
  await apply.click();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'Make South stand out and add the source Survey.Added the source.Highlight SouthSet the source to “Survey”AppliedUndo',
    );
  await expect.element(preview(studio).getByText('Survey', { exact: false })).toBeVisible();
  await studio.log.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(savedProject).toEqual(before);
});

it('an explicit orange highlight inside a longer request needs no second press', async () => {
  const studio = await connected(
    [
      () => modelTools([orange, { name: 'text_set', input: { key: 'source', text: 'Survey' } }]),
      () => modelText('Added the source.'),
    ],
    income,
  );
  const request = 'Highlight Massachusetts in orange, mute the others and add the source Survey.';
  await send(studio, request);
  await expect
    .element(studio.log)
    .toHaveTextContent(
      `${request}Added the source.Highlight Massachusetts in #ff8800Set the source to “Survey”AppliedUndo`,
    );
});

it('Cancel names the skipped highlight and leaves only the earlier title applied', async () => {
  const studio = await connected(
    [
      () =>
        modelTools([
          ...titleAndHighlight,
          { name: 'text_set', input: { key: 'source', text: 'Survey' } },
        ]),
    ],
    sales,
  );
  const before = await savedProject();
  await send(studio, 'Set a title, make South stand out and credit Survey.');
  await studio.log.getByRole('button', { name: 'Cancel' }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'Set a title, make South stand out and credit Survey.Changed 1 setting.Set the title to “Regional sales”Skipped “Highlight South” and the rest of the request.Partially appliedUndo',
    );
  await expect
    .poll(savedProject)
    .toEqual(applyOk(before, 'text.set', { key: 'title', text: 'Regional sales' }).project);
  await studio.log.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(savedProject).toEqual(before);
});

it('reviews the whole batch before applying a teal highlight, labels, an axis title and a note', async () => {
  const project = chartProject('line', {
    refine: 0,
    table: dataTable(
      [
        { Year: '2019-01-01', Bus: 300, Rail: 200, Bike: 50 },
        { Year: '2020-01-01', Bus: 250, Rail: 180, Bike: 80 },
        { Year: '2021-01-01', Bus: 270, Rail: 210, Bike: 120 },
      ],
      { roles: { labels: ['Year'], values: ['Bus', 'Rail', 'Bike'] } },
    ),
  });
  const studio = await connected(
    [
      () =>
        modelTools([
          { name: 'colors_setHighlight', input: { values: ['Bike'], color: '#0d9488' } },
          { name: 'labels_setEndpointLabels', input: { choice: 'on' } },
          { name: 'axis_setTitle', input: { axis: 'y', title: 'Trips (millions)' } },
          {
            name: 'annotation_add',
            input: { draft: { kind: 'text', x: '2020-01-01', y: '250', text: 'Pandemic' } },
          },
        ]),
      () => modelText('Done.'),
    ],
    project,
  );
  const before = await savedProject();
  const words =
    'Highlight Bike in teal and mute the others, label the lines at their ends, title the vertical axis Trips (millions), and add a note at 2020 saying Pandemic';
  await send(studio, words);
  const labels =
    'Highlight Bike in #0d9488Show endpoint labelsSet the vertical axis title to “Trips (millions)”Add the note “Pandemic”';
  expect(studio.log.element().textContent).toBe(
    `${words + labels}This will mute the other series.ApplyCancel`,
  );
  expect(await savedProject()).toEqual(before);
  await studio.log.getByRole('button', { name: 'Apply' }).click();
  await expect.element(studio.log).toHaveTextContent(`${words}Done.${labels}AppliedUndo`);
  await expect.element(preview(studio).getByText('Pandemic')).toBeVisible();
  await expect.element(preview(studio).getByText('Trips (millions)')).toBeVisible();
  await studio.log.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(savedProject).toEqual(before);
});

it('a long approval lists every edit through the final credit and Cancel leaves them all out', async () => {
  const notes = Array.from(
    { length: 25 },
    (_, index) => `Regional note ${String.fromCharCode(65 + index)}`,
  );
  const studio = await connected(
    [
      () =>
        modelTools([
          highlight('South'),
          ...notes.map((text) => ({ name: 'text_set', input: { key: 'title', text } })),
          { name: 'text_set', input: { key: 'source', text: 'Survey' } },
        ]),
    ],
    sales,
  );
  const before = await savedProject();
  await send(studio, request);
  expect(studio.log.element().textContent).toBe(
    request +
      'Highlight South' +
      notes.map((text) => `Set the title to “${text}”`).join('') +
      'Set the source to “Survey”This will mute the other bars.ApplyCancel',
  );
  await studio.log.getByRole('button', { name: 'Cancel' }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      `${request}Skipped “Highlight South” and the rest of the request. Nothing changed.`,
    );
  expect(await savedProject()).toEqual(before);
});

it('a later type approval explains what happens to the time axis before Apply', async () => {
  let toolResult: unknown;
  const project = chartProject('line', {
    refine: 0,
    title: 'Monthly trips',
    table: dataTable(
      [
        { Month: '2024-01-01', Bus: 10, Rail: 20 },
        { Month: '2024-03-01', Bus: 15, Rail: 12 },
        { Month: '2024-04-01', Bus: 20, Rail: 10 },
      ],
      { roles: { labels: ['Month'], values: ['Bus', 'Rail'] } },
    ),
  });
  const studio = await connected(
    [
      () => modelTools([highlight('Bus')]),
      () => modelTools([{ name: 'data_setColumnType', input: { column: 'Month', type: 'text' } }]),
      ({ messages }) => {
        toolResult = messages.at(-1)?.content;
        return modelText('Done.');
      },
      () => modelText('Still dates.'),
    ],
    project,
  );
  const before = await savedProject();
  const words = 'Make Bus stand out and read Month as text.';
  await send(studio, words);
  const apply = studio.log.getByRole('button', { name: 'Apply' });
  await apply.click();
  await expect.element(studio.log.getByText(/The horizontal axis/)).toBeVisible();
  const approval = studio.log.element().textContent;
  await apply.click();
  const notice = 'The horizontal axis still shows Month as dates.';
  const applied = `${words}Done.Highlight BusRead Month as text${notice}`;
  await expect.element(studio.log).toHaveTextContent(`${applied}AppliedUndo`);
  expect(approval).toBe(`${words}Highlight BusRead Month as text${notice}ApplyCancel`);
  expect(toolResult).toBe('Read Month as text\nThe horizontal axis still shows Month as dates.');
  await expect
    .poll(async () => {
      const saved = await savedProject();
      return [saved.sourceFields?.Month?.type, chartOf(saved.spec)?.encoding.x?.type];
    })
    .toEqual(['text', 'temporal']);
  await studio.log.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(savedProject).toEqual(before);
  await expect.element(studio.log).toHaveTextContent(`${applied}UndoneRedo`);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'Monthly trips', exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(studio.log).toHaveTextContent(`${applied}Undone`);
  await send(studio, 'Which axis?');
  await expect
    .element(studio.log)
    .toHaveTextContent(`${applied}UndoneEarlier messages weren’t sent.Which axis?Still dates.`);
});
