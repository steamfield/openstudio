/** Follows a reply's edits through manual changes and editor history. */

import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { afterEach, expect, it } from 'vitest';
import { App } from '../app/App';
import { closePanel } from '../test/assistant';
import { assistantChart } from '../test/assistant-projects';
import { type ModelBody, modelText, modelTools, stubCustomModel } from '../test/network/models';
import { savedProject } from '../test/opened-chart-id';
import { preview } from '../test/visualize-step';
import {
  connectedSession,
  liveEditorDeps,
  sentBody,
  userText,
} from './assistant-session.test-support';
import { connected, held } from './conversation.test-support';
import { forgetKey } from './keys/vault';

afterEach(async () => {
  await forgetKey('custom');
});

const edit = () => sseResponse(title.exchanges[0].events.map(({ frame }) => frame));

async function send(studio: Awaited<ReturnType<typeof connected>>) {
  await studio.request.fill('Set a title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
}

it('a manual title during the held second round stops streaming and remains a separate step', async () => {
  const live = held();
  const studio = await connected([edit, live.response]);
  await send(studio);
  await expect.element(studio.log.getByText('Round 2')).toBeVisible();
  live.text('Checking the chart.');
  await expect.element(studio.log.getByText('Checking the chart.')).toBeVisible();
  const field = studio.getByRole('textbox', { name: 'Title', exact: true });
  await expect.element(field).toHaveValue('Assistant title');
  await field.fill('Manual title');
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await expect.element(field).toHaveFocus();
  await expect.element(field).toHaveValue('Manual title');
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'Set a titleChecking the chart.Set the title to “Assistant title”Stopped because you edited the chart. 1 change was applied. · SupersededEdit requestTry again',
    );
  await expect.element(studio.log.getByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Set the title to “Manual title”');
  await undo.click();
  await expect.element(field).toHaveValue('Assistant title');
});

const done = () => sseResponse(title.exchanges[1].events.map(({ frame }) => frame));
const label = 'Set the title to “Assistant title”';

it('editor Undo and reply Redo follow the original answer and keep the reply action focused', async () => {
  const studio = await connected([edit, done]);
  await send(studio);
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  const canvas = studio.getByRole('main', { name: 'Canvas' });
  const action = (name: string) => reply.getByRole('button', { name, exact: true });
  await expect.element(reply).toHaveTextContent(`Updated the title.${label}AppliedUndo`);
  await canvas.getByRole('button', { name: 'Undo' }).click();
  await expect.element(reply).toHaveTextContent(`Updated the title.${label}UndoneRedo`);
  await action('Redo').click();
  await expect.element(reply).toHaveTextContent(`Updated the title.${label}RedoneUndo`);
  await expect.element(action('Undo')).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(action('Redo')).toHaveFocus();
  await canvas.getByRole('button', { name: 'Redo' }).click();
  await expect.element(reply).toHaveTextContent(`Updated the title.${label}RedoneUndo`);
});

it('a superseded reply loses Undo and only the next undone step offers Redo', async () => {
  const studio = await connected([edit, done]);
  await studio.getByRole('tab', { name: 'Annotate' }).click();
  const field = studio.getByRole('textbox', { name: 'Title', exact: true });
  await field.fill('Earlier');
  await send(studio);
  const undo = studio.getByRole('main', { name: 'Canvas' }).getByRole('button', { name: 'Undo' });
  await expect.element(studio.log.getByRole('button', { name: 'Undo' })).toBeVisible();
  await field.fill('Later');
  await expect.element(studio.log.getByText('Superseded', { exact: true })).toBeVisible();
  await expect.element(studio.log.getByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  await undo.click();
  await studio.log.getByRole('button', { name: 'Undo' }).click();
  await expect.element(field).toHaveValue('Earlier');
  const redo = studio.log.getByRole('button', { name: 'Redo' });
  await expect.element(redo).toBeVisible();
  await undo.click();
  await expect.element(redo).not.toBeInTheDocument();
  await expect.element(studio.log.getByText('Undone', { exact: true })).toBeVisible();
  await field.fill('New branch');
  await expect.element(studio.log.getByText('Undone', { exact: true })).toBeVisible();
  await expect.element(redo).not.toBeInTheDocument();
});

it('a repeated label on a discarded branch cannot restore the old reply', async () => {
  const studio = await connected([edit, done, edit, done]);
  await send(studio);
  await studio.log.getByRole('button', { name: 'Undo' }).click();
  await send(studio);
  const replies = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .poll(() => replies.elements().map((reply) => reply.textContent))
    .toEqual([`Updated the title.${label}Undone`, `Updated the title.${label}AppliedUndo`]);
});

it('reopening a saved answer without history shows only the original answer and changes', async () => {
  const studio = await connected([edit, done]);
  await send(studio);
  await expect.element(studio.log.getByText('Applied', { exact: true })).toBeVisible();
  const hash = location.hash;
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect
    .element(studio.getByRole('link', { name: 'Assistant title', exact: true }))
    .toBeVisible();
  await studio.rerender(<p>Reopening</p>);
  await expect.element(studio.getByText('Reopening', { exact: true })).toBeVisible();
  history.replaceState(null, '', hash);
  await studio.rerender(<App />);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect
    .poll(() => studio.log.element().textContent)
    .toBe(`Set a titleUpdated the title.${label}`);
});

it('the next request and preview tell the model about an undone successful reply', async () => {
  const harness = liveEditorDeps(assistantChart());
  const { bodies } = stubCustomModel([edit, done, done]);
  const session = await connectedSession(harness);
  session.send('Title');
  await expect.poll(() => session.view().running).toBe(false);
  harness.dispatch({ type: 'undone' });
  session.editorChanged();
  const preview = sentBody(session.preview('Keep it?'));
  session.send('Keep it?');
  await expect.poll(() => session.view().running).toBe(false);
  expect(bodies.at(-1)).toEqual(preview);
  expect(preview.messages.at(-1)).toEqual({
    role: 'user',
    content: userText(
      harness.state().history.present,
      'Keep it?\n\nCurrent edit status by earlier request:\n1. Undone',
    ),
  });
});

it('reopens editor reversals made with the assistant closed without restoring actions', async () => {
  const studio = await connected([
    edit,
    done,
    () => modelTools([{ name: 'text_set', input: { key: 'title', text: 'Second title' } }]),
    done,
  ]);
  await send(studio);
  await expect.element(studio.log.getByText('Applied', { exact: true })).toBeVisible();
  await send(studio);
  await expect.element(studio.log.getByText('Set the title to “Second title”')).toBeVisible();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await closePanel(studio);
  const canvas = studio.getByRole('main', { name: 'Canvas' });
  const undo = canvas.getByRole('button', { name: 'Undo' });
  // Undo both replies, then restore just the first so both markers must survive together.
  await undo.click();
  await expect.element(undo).toHaveAccessibleDescription(`Assistant: ${label}`);
  await undo.click();
  await canvas.getByRole('button', { name: 'Redo' }).click();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'Assistant title', exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const replies = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .poll(() => replies.elements().map((reply) => reply.textContent))
    .toEqual([
      `Updated the title.${label}Redone`,
      'Updated the title.Set the title to “Second title”Undone',
    ]);
});

it('an unrelated note keeps the applied title without offering Undo', async () => {
  const studio = await connected([edit, done]);
  await send(studio);
  await expect.element(studio.log.getByText('Applied', { exact: true })).toBeVisible();
  await studio.getByRole('textbox', { name: 'Notes', exact: true }).fill('Manual note');
  await expect
    .element(studio.log)
    .toHaveTextContent(`Set a titleUpdated the title.${label}Applied`);
  await expect.element(studio.log.getByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
});

const monthly = assistantChart({
  table: dataTable(
    Array.from({ length: 8 }, (_, index) =>
      ['Online', 'Store'].map((channel, offset) => ({
        Month: `2024-0${index + 1}-01`,
        Channel: channel,
        Sales: 20 + offset * 10 + index,
      })),
    ).flat(),
    { roles: { labels: ['Month'], values: ['Sales'], groupBy: ['Channel'] } },
  ),
});

it('a prose answer after Undo cannot stand as an edit receipt', async () => {
  const studio = await connected(
    [
      () =>
        modelTools([
          { name: 'colors_setHighlight', input: { values: ['Online'], color: '#ff8800' } },
        ]),
      () => modelText('Highlighted Online.'),
      () => modelText('Done. Online stays highlighted in orange.'),
    ],
    monthly,
  );
  const before = await savedProject();
  await studio.request.fill('Highlight Online in orange.');
  await studio.userEvent.keyboard('{Enter}');
  await studio.log.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(savedProject).toEqual(before);
  await studio.request.fill('Keep the orange highlight.');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'Highlight Online in orange.Highlighted Online.Highlight Online in #ff8800UndoneRedoKeep the orange highlight.Done. Online stays highlighted in orange.No chart changes in this reply.',
    );
  expect(await savedProject()).toEqual(before);
});

it('a tick request reports the labels in the current date axis preview', async () => {
  const results: unknown[] = [];
  const studio = await connected(
    [
      () => modelTools([{ name: 'axis_setTickCount', input: { axis: 'x', count: 8 } }]),
      (body: ModelBody) => {
        results.push(...body.messages.filter((m) => m.role === 'tool').map((m) => m.content));
        return modelText('All eight labels show.');
      },
    ],
    monthly,
  );
  const widths = studio.getByRole('radiogroup', { name: 'Preview width' });
  await widths.getByText('Phone', { exact: true }).click();
  await studio.request.fill('Show all eight monthly tick labels');
  await studio.userEvent.keyboard('{Enter}');
  const change = studio.log.getByRole('group', {
    name: 'Show about 8 ticks on the horizontal axis',
  });
  const months = preview(studio).getByText(/^((Jan|Feb|Mar|Apr|May|Jun|Jul|Aug) )?2024$/);
  await expect.element(change).toBeVisible();
  const result = () => [
    months.elements().map((label) => label.textContent),
    change.element().textContent,
  ];
  await expect
    .poll(result)
    .toEqual([
      ['2024', 'Aug 2024'],
      'Show about 8 ticks on the horizontal axis2 labels show in this preview.',
    ]);
  await expect.element(studio.log.getByText('All eight labels show.')).toBeVisible();
  expect(preview(studio).element().clientWidth).toBe(320);
  expect(results).toEqual([
    'Show about 8 ticks on the horizontal axis\n2 labels show in the 320 px preview.',
  ]);
  await widths.getByText('Desktop', { exact: true }).click();
  await expect
    .poll(result)
    .toEqual([
      ['2024', 'Feb 2024', 'Mar 2024', 'Apr 2024', 'May 2024', 'Jun 2024', 'Jul 2024', 'Aug 2024'],
      'Show about 8 ticks on the horizontal axis8 labels show in this preview.',
    ]);
});
