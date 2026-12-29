/** Exercises private draft ownership, navigation and recovery through the editor. */
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { announceFolderChanged, announceLibraryChange } from '../charts/library-events';
import { findDataKeys } from '../test/find-data';
import { modelText, stubFindDataModel } from '../test/network/models';
import { candidates, findDataScenario } from '../test/one-composer';
import { renderStudio } from '../test/studio';
import { goToStep, openSample, type Studio } from '../test/visualize-step';
import { held, panel } from './assistant-panel.test-support';
import { forgetKey } from './keys/vault';

afterEach(() => forgetKey('custom'));

const title = 'Amazon pulls away from its peers';
const button = (studio: Studio, name: string) => studio.getByRole('button', { name, exact: true });
const library = (studio: Studio) =>
  studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();

function scope() {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw Error('Expected chart');
  return { version: 1, chartId: route.id, library: 'browser', owner: 'local' };
}

const key = (chartId: string) => `openstudio-assistant-draft:${chartId}`;

async function reopen(studio: Studio) {
  await studio.getByRole('link', { name: title, exact: true }).click();
  await button(studio, 'Assistant').click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  return request;
}

it('keeps multiline text across steps, docking, close, a new chart, Back and the library without sending', async () => {
  const studio = await panel();
  await goToStep(studio, 'Data');
  await studio.request.fill('First');
  await studio.userEvent.keyboard('{Shift>}{Enter}{/Shift}Second');
  await goToStep(studio, 'Visualize');
  await goToStep(studio, 'Publish');
  await button(studio, 'Arrange panels').click();
  await studio.getByRole('menuitem', { name: 'Move assistant to the right' }).click();
  await button(studio, 'Close the assistant').click();
  await button(studio, 'Assistant').click();
  await expect.element(studio.request).toHaveValue('First\nSecond');
  await goToStep(studio, 'Data');
  const original = location.hash;
  await openSample(studio, 'A clear comparison');
  await button(studio, 'Assistant').click();
  await expect.element(studio.request).toHaveValue('');
  await studio.request.fill('Other chart');
  history.back();
  await expect.poll(() => location.hash).toBe(original);
  await button(studio, 'Assistant').click();
  await expect.element(studio.request).toHaveValue('First\nSecond');
  await library(studio);
  await expect.element(await reopen(studio)).toHaveValue('First\nSecond');
  await button(studio, 'Discard draft').click();
  await library(studio);
  await expect.element(await reopen(studio)).toHaveValue('');
  expect(studio.bodies).toEqual([]);
});

it('restores the next draft after leaving during a reply without replaying either request', async () => {
  const live = held();
  const studio = await panel([live.response]);
  await studio.request.fill('Explain');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(button(studio, 'Stop')).toBeVisible();
  await studio.request.fill('Next question');
  const sent = structuredClone(studio.bodies);
  await library(studio);
  await expect.element(await reopen(studio)).toHaveValue('Next question');
  await expect
    .element(studio.log.getByRole('article', { name: 'Your request' }))
    .toHaveTextContent('Explain');
  expect(studio.bodies).toEqual(sent);
});

it('offers Edit request after a failed Send without silently resubmitting it', async () => {
  const studio = await panel([
    () => Response.json({ error: { message: 'Invalid request' } }, { status: 400 }),
  ]);
  await studio.request.fill('Explain the chart');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.log.getByRole('article', { name: 'Your request' }))
    .toHaveTextContent('Explain the chart');
  await expect.element(studio.request).toHaveValue('');
  await expect.element(button(studio, 'Edit request')).toBeVisible();
  const sent = structuredClone(studio.bodies);
  await button(studio, 'Edit request').click();
  await expect.element(studio.request).toHaveValue('Explain the chart');
  expect(studio.bodies).toEqual(sent);
});

it('keeps a draft in memory and warns about reload when tab storage refuses writes', async () => {
  const studio = await panel();
  const draftKey = key(scope().chartId);
  const write = Storage.prototype.setItem;
  const denied = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    k,
    v,
  ) {
    if (this === sessionStorage && k === draftKey)
      throw new DOMException('Quota', 'QuotaExceededError');
    write.call(this, k, v);
  });
  onTestFinished(() => denied.mockRestore());
  await studio.request.fill('Keep my draft');
  await expect
    .element(
      studio.getByText(
        'This draft is only in memory. Reloading or closing this tab will discard it.',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  await library(studio);
  await expect.element(await reopen(studio)).toHaveValue('Keep my draft');
  denied.mockRestore();
  await button(studio, 'Discard draft').click();
  await expect
    .poll(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
    .toBe(true);
});

it('removes another member’s text, including drafts of other charts, before opening the composer', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  const studio = await renderStudio({
    beforeMount() {
      for (const chartId of [scope().chartId, 'another'])
        sessionStorage.setItem(
          key(chartId),
          JSON.stringify({ ...scope(), chartId, owner: 'someone else', ordinary: 'Private words' }),
        );
    },
  });
  await button(studio, 'Assistant').click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await expect.element(request).toHaveValue('');
  expect([
    sessionStorage.getItem(key(scope().chartId)),
    sessionStorage.getItem(key('another')),
  ]).toEqual([null, null]);
  expect(model.bodies).toEqual([]);
});

it('forgets a deleted chart even after returning to the library', async () => {
  const studio = await panel();
  const id = scope().chartId;
  await studio.request.fill('Temporary');
  await library(studio);
  await expect.element(studio.getByRole('link', { name: title })).toBeVisible();
  expect(JSON.parse(sessionStorage.getItem(key(id)) ?? 'null')).toEqual({
    version: 1,
    owner: 'local',
    library: 'browser',
    chartId: id,
    ordinary: 'Temporary',
  });
  announceLibraryChange(id, null);
  expect(sessionStorage.getItem(key(id))).toBeNull();
});

it('stores only the edited review text and removes it on discard while retaining ordinary text', async () => {
  const { studio } = await findDataScenario('plan');
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(button(studio, 'Use this data')).toBeEnabled();
  await request.fill('Only 2024');
  await button(studio, 'Back to chat').click();
  await request.fill('Explain the columns');
  const read = () => JSON.parse(sessionStorage.getItem(key(scope().chartId)) ?? 'null');
  const expected = { ...scope(), ordinary: 'Explain the columns' };
  await expect
    .poll(read)
    .toEqual({ ...expected, review: { id: expect.any(String), text: 'Only 2024' } });
  await button(studio, 'Discard').click();
  await expect.poll(read).toEqual(expected);
  await expect
    .element(studio.getByText('This chart is waiting for data.', { exact: true }))
    .toBeVisible();
});

it('Enter on the chart shortcut sends a chat turn and never starts suggestions', async () => {
  await findDataKeys();
  const model = stubFindDataModel([() => modelText('A line would work.')]);
  const studio = await renderStudio({ hash: '#/data' });
  await button(studio, 'Assistant').click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await button(studio, 'Close the assistant').click();
  await button(studio, 'Ask the assistant to suggest charts').click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  const prompt = 'Suggest charts that show what this data says, each with a title and description.';
  await expect.element(request).toHaveValue(prompt);
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByRole('log')).toHaveTextContent(`${prompt}A line would work.`);
  expect(model.bodies.map((body) => body.messages.map((message) => message.role))).toEqual([
    ['system', 'user'],
  ]);
});

it('keeps a size question apart from ordinary chat across a library visit', async () => {
  const studio = await panel();
  await studio.request.fill('A shared title');
  await goToStep(studio, 'Publish');
  const social = studio.getByRole('radiogroup', { name: 'Image output' }).getByText('Social sizes');
  await social.click();
  await button(studio, 'Review sizes with assistant').click();
  await expect.element(button(studio, 'Back to draft')).toBeVisible();
  await studio.request.fill('Check my portrait');
  await library(studio);
  const field = await reopen(studio);
  await expect.element(field).toHaveValue('A shared title');
  await goToStep(studio, 'Publish');
  await social.click();
  await expect.element(field).toHaveValue('Check my portrait');
  await button(studio, 'Back to draft').click();
  await expect.element(field).toHaveValue('A shared title');
  expect(studio.bodies).toEqual([]);
});

it('leaving a suggestion run keeps its exact brief, asks before replacing newer text and sends nothing on return', async () => {
  const live = held();
  const studio = await panel([live.response]);
  await goToStep(studio, 'Data');
  const brief = '  Highest first.\nUse dollars.  ';
  await studio.request.fill(brief);
  const suggest = button(studio, 'Suggest from this request');
  await suggest.dblClick();
  await expect.element(button(studio, 'Stop')).toBeVisible();
  await studio.request.fill('Keep this instead');
  await expect.element(suggest).toBeDisabled();
  await expect.poll(() => studio.bodies.length).toBe(1);
  const sent = structuredClone(studio.bodies);
  await library(studio);
  const field = await reopen(studio);
  await expect.element(field).toHaveValue('Keep this instead');
  await expect.element(studio.getByRole('heading', { name: 'Suggestions for' })).toBeVisible();
  await button(studio, 'Edit request').click();
  await button(studio, 'Cancel').click();
  await expect.element(field).toHaveValue('Keep this instead');
  await button(studio, 'Edit request').click();
  await button(studio, 'Replace draft').click();
  await expect.element(field).toHaveValue(brief);
  await button(studio, 'Clear brief').click();
  await expect.element(button(studio, 'Edit request')).not.toBeInTheDocument();
  expect(studio.bodies).toEqual(sent);
});

it('restores only the waiting search’s question when that search resumes', async () => {
  const { studio, model } = await findDataScenario('waiting');
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(button(studio, 'Send')).toBeEnabled();
  await request.fill('Illinois rents in 2024');
  await library(studio);
  await studio.getByRole('link', { name: 'HUD Fair Market Rents', exact: true }).click();
  await button(studio, 'Resume search').click();
  await expect.element(request).toHaveValue('Illinois rents in 2024');
  expect(model.bodies).toEqual([]);
});

it('removes the live draft and cancels delayed writes when the library session changes', async () => {
  const studio = await panel();
  const draftKey = key(scope().chartId);
  await studio.request.fill('Member only');
  await expect
    .poll(() => JSON.parse(sessionStorage.getItem(draftKey) ?? 'null'))
    .toEqual({ ...scope(), ordinary: 'Member only' });
  await studio.request.fill('Another edit');
  announceFolderChanged();
  await expect.element(studio.request).toHaveValue('');
  await library(studio);
  await expect.element(studio.getByRole('link', { name: title })).toBeVisible();
  expect(sessionStorage.getItem(draftKey)).toBeNull();
});

it('clearing the suggestions leaves their brief available only until leaving the chart', async () => {
  const studio = await panel(candidates());
  await goToStep(studio, 'Data');
  await studio.request.fill('Compare companies');
  await button(studio, 'Suggest from this request').click();
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Suggested charts' })
        .getByRole('button', { name: 'Table', exact: true }),
    )
    .toBeEnabled();
  await button(studio, 'Clear suggestions').click();
  await expect.element(button(studio, 'Edit request')).toBeEnabled();
  await library(studio);
  await expect.element(await reopen(studio)).toHaveValue('');
  await expect.element(button(studio, 'Edit request')).not.toBeInTheDocument();
});
