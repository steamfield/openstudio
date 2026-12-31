/** Exercises private draft ownership, navigation and recovery through the editor. */
import { emptyTranscript } from '@openstudio/core/assistant/transcript';
import { acceptedSource } from '@openstudio/core/opendata/accepted-source';
import { queryOrigin } from '@openstudio/core/opendata/query-origin';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { parseAppRoute } from '../app/routes';
import { announceFolderChanged, announceLibraryChange } from '../charts/library-events';
import { openSessionOwner, type SessionOwner } from '../opendata/pending-owner';
import { claimPendingSearches, forgetTabRequests } from '../opendata/pending-request';
import { openStore } from '../store/open-store';
import { createServedToken } from '../store/served-token';
import { openSentOptions, seeSentPreview } from '../test/assistant';
import { saveStatus } from '../test/autosave';
import { paste } from '../test/clipboard';
import { renameDocument } from '../test/document-menu';
import { findDataKeys, proposalAnswers, QUESTION } from '../test/find-data';
import { network } from '../test/network/browser';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { refuseRequests } from '../test/network/studio-server';
import { candidates, findDataScenario, openData } from '../test/one-composer';
import { textFrames } from '../test/organization-assistant';
import { renderStudio } from '../test/studio';
import { goToStep, openSample, type Studio } from '../test/visualize-step';
import { useAssistantDraft } from './assistant-draft';
import { held, lastUserContent, panel } from './assistant-panel.test-support';
import { forgetKey } from './keys/vault';
import { CHAT, open, setup } from './organization.test-support';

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

async function memoryDraft() {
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
  return { studio, denied };
}

it('signing out erases memory drafts and immediately releases the unload warning', async () => {
  const { studio } = await memoryDraft();
  forgetTabRequests();
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  await expect.element(studio.request).toHaveValue('');
  await library(studio);
  await expect.element(await reopen(studio)).toHaveValue('');
});

it('keeps a draft in memory and warns about reload when tab storage refuses writes', async () => {
  const { studio, denied } = await memoryDraft();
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

it('Enter on the chart shortcut waits for the author and starts one suggestion run', async () => {
  await findDataKeys();
  const model = stubFindDataModel(candidates());
  const studio = await renderStudio({ hash: '#/data' });
  await button(studio, 'Assistant').click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await button(studio, 'Close the assistant').click();
  await button(studio, 'Ask the assistant to suggest charts').click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  const prompt = 'Suggest charts that show what this data says, each with a title and description.';
  await expect.element(request).toHaveValue(prompt);
  expect(model.bodies).toEqual([]);
  await studio.userEvent.keyboard('{Enter}');
  const choices = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(choices.getByRole('button', { name: 'Table', exact: true })).toBeEnabled();
  expect(
    choices
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(['ComparisonCompares companies', 'RankingRanks companies', 'TableLists companies']);
  expect(model.bodies.map((body) => body.messages.map((message) => message.role))).toEqual([
    ['system', 'user'],
    ['system', 'user', 'assistant', ...Array(6).fill('tool')],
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

function DraftField({ owner, signedOut = false }: { owner: SessionOwner; signedOut?: boolean }) {
  const { ordinary, setOrdinary, blocked } = useAssistantDraft(
    owner,
    'rent',
    signedOut,
    undefined,
    undefined,
  );
  return (
    <textarea
      aria-label={signedOut ? 'Signed out' : 'Draft'}
      disabled={blocked}
      value={ordinary.text}
      onChange={(event) => setOrdinary({ text: event.target.value })}
    />
  );
}

it.each([
  ['keeps the text when the server renews this member’s session', 'ready', 'Keep this too'],
  ['clears the text when the session now belongs to someone else', 'changed', ''],
] as const)('%s', async (_name, status, text) => {
  const token = createServedToken('initial', async () =>
    status === 'ready' ? { status, token: 'renewed' } : { status },
  );
  const owner = await openSessionOwner({ location: { kind: 'server', host: 'a.example' }, token });
  if (!owner) throw Error('Expected a member');
  const screen = await render(<DraftField owner={owner} />);
  onTestFinished(async () => {
    await screen.unmount();
    forgetTabRequests();
  });
  const field = screen.getByRole('textbox', { name: 'Draft' });
  await field.fill('Keep this');
  await screen.rerender(<DraftField owner={owner} signedOut />);
  await expect.element(screen.getByRole('textbox', { name: 'Signed out' })).toHaveValue('');
  await token.refreshToken('initial').catch(() => null);
  await screen.rerender(<DraftField owner={owner} />);
  if (text) await field.fill(text);
  else await expect.element(field).toBeDisabled();
  await expect.element(field).toHaveValue(text);
  await expect
    .poll(() => JSON.parse(sessionStorage.getItem(key('rent')) ?? '{}').ordinary ?? '')
    .toBe(text);
});

it('opening the library drops other members’ drafts before the assistant loads, and signing out drops all', () => {
  const mine = { library: 'server:a.example', owner: 'me' };
  const save = (id: string, owner: string) =>
    sessionStorage.setItem(key(id), JSON.stringify({ ...mine, owner, ordinary: id }));
  const kept = () => ['mine', 'theirs', 'broken'].map((id) => sessionStorage.getItem(key(id)));
  onTestFinished(forgetTabRequests);
  save('mine', 'me');
  save('theirs', 'them');
  sessionStorage.setItem(key('broken'), '{');
  const own = sessionStorage.getItem(key('mine'));
  claimPendingSearches(mine);
  expect(kept()).toEqual([own, null, null]);
  forgetTabRequests();
  expect(kept()).toEqual([null, null, null]);
});

it('editing a failed Publish request keeps its checks until Discard draft', async () => {
  const studio = await panel([
    () => Response.json({ error: { message: 'Invalid request' } }, { status: 400 }),
    () => modelText('Finished.'),
  ]);
  await goToStep(studio, 'Publish');
  await button(studio, 'Go to Checks').click();
  const message = 'Alt text is automatic. Write one in Annotate.';
  await studio
    .getByRole('region', { name: 'Checks' })
    .getByRole('listitem')
    .filter({ hasText: message })
    .getByRole('button', { name: 'Fix with assistant' })
    .click();
  await expect.element(studio.request).toHaveValue(message);
  await button(studio, 'Send').click();
  await button(studio, 'Edit request').click();
  await studio.request.fill('Describe the trend');
  await library(studio);
  await expect.element(await reopen(studio)).toHaveValue('Describe the trend');
  await seeSentPreview(studio);
  await expect
    .element(studio.getByRole('dialog').getByText(message, { exact: true }))
    .toBeVisible();
  await button(studio, 'Close').click();
  await button(studio, 'Discard draft').click();
  await studio.request.fill('What about the title?');
  await button(studio, 'Send').click();
  await expect.element(studio.getByText('Finished.', { exact: true })).toBeVisible();
  expect(lastUserContent(studio.bodies[1])).not.toContain('Checks:');
});

it('hides an expired draft and lets the same member send after signing back in', async () => {
  const { server, studio } = await setup();
  await open(studio);
  const field = studio.getByRole('textbox', { name: 'Request', exact: true });
  await field.fill('Private draft');
  const stored = () =>
    Object.keys(sessionStorage).flatMap((name) => {
      const text = sessionStorage.getItem(name) ?? '';
      return text.includes('Private draft') ? [name] : [];
    });
  // While signed in the tab keeps it, so a reload or a sign-in redirect loses nothing.
  await expect.poll(stored).toHaveLength(1);
  await server.signOut(server.accounts.member.email);
  await renameDocument(studio, 'Waiting to save');
  await expect.element(saveStatus(studio)).toHaveTextContent('Not saved');
  await expect.element(field).toHaveValue('');
  await expect.element(field).toBeDisabled();
  expect(stored()).toEqual([]);
  await server.signIn(server.accounts.member.email);
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await expect.element(field).toBeEnabled();
  await expect.element(field).toHaveValue('Private draft');
  await expect.poll(stored).toHaveLength(1);
  await server.provider.queue(CHAT, { frames: textFrames('Ready.', 1, 1) });
  await button(studio, 'Send').click();
  await expect.element(studio.getByRole('log')).toHaveTextContent('Private draftReady.');
});

it('a session that cannot be checked for a moment keeps the draft and its Publish checks', async () => {
  const { server, studio } = await setup();
  await open(studio);
  const field = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(field).toBeEnabled();
  await goToStep(studio, 'Publish');
  await button(studio, 'Go to Checks').click();
  const message = 'Alt text is automatic. Write one in Annotate.';
  await studio
    .getByRole('region', { name: 'Checks' })
    .getByRole('listitem')
    .filter({ hasText: message })
    .getByRole('button', { name: 'Fix with assistant' })
    .click();
  await expect.element(field).toHaveValue(message);
  await field.fill('Describe the trend');
  let unavailable = true;
  network.use(
    refuseRequests(
      'GET',
      (path) => path === './',
      { status: 503 },
      () => unavailable,
    ),
  );
  await server.signIn(server.accounts.member.email);
  await renameDocument(studio, 'Waiting to save');
  await expect.element(field).toBeDisabled();
  await expect.element(field).toHaveValue('Describe the trend');
  unavailable = false;
  await renameDocument(studio, 'Saved again');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await expect.element(field).toBeEnabled();
  await seeSentPreview(studio);
  await expect
    .element(studio.getByRole('dialog').getByText(message, { exact: true }))
    .toBeVisible();
});

it('reopening a fixed group draft still blocks a result with other states', async () => {
  await findDataKeys();
  openData();
  stubFindDataModel([
    () => modelTools([{ name: 'revise_opendata', input: { question: 'Rent over time' } }]),
    ...proposalAnswers(),
  ]);
  const origin = queryOrigin(
    {
      title: 'Rent',
      sql: 'SELECT State, Year, Rent FROM "hud/fair-market-rents" WHERE Year = 2024',
    },
    0,
  );
  if (!origin.ok) throw Error(origin.reason);
  const project = {
    ...pastedProject(
      dataTable([
        { State: 'Illinois', Year: 2024, Rent: 1200 },
        { State: 'Iowa', Year: 2024, Rent: 900 },
      ]),
    ),
    dataOrigin: origin.origin,
  };
  const studio = await renderStudio({
    project,
    hash: '#/data',
    async beforeMount() {
      const { store } = await openStore();
      await store.putAssistant(scope().chartId, {
        sendRows: false,
        transcript: emptyTranscript(),
        acceptedPublicSource: acceptedSource(project),
      });
    },
  });
  const chart = location.hash;
  await button(studio, 'Assistant').click();
  await button(studio, 'See this over time · needs more years').click();
  await button(studio, 'Fill request').click();
  const question =
    'Show Rent over time for only these 2 states in every year: Illinois, Iowa. Keep the current measure and units.';
  const field = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(field).toHaveValue(question);
  await library(studio);
  await expect.element(studio.getByRole('heading', { name: 'All charts' })).toBeVisible();
  location.hash = chart;
  await button(studio, 'Assistant').click();
  await expect.element(field).toHaveValue(question);
  await button(studio, 'Send').click();
  await expect
    .element(studio.getByText('This result does not keep the same 2 states.', { exact: true }))
    .toBeVisible();
  await expect.element(button(studio, 'Use this data')).toBeDisabled();
});

it('a chart deleted during sign-out stays blocked when the member reconnects', async () => {
  const owner = await openSessionOwner({ location: { kind: 'browser' } });
  if (!owner) throw Error('Expected a browser owner');
  const screen = await render(<DraftField owner={owner} />);
  onTestFinished(async () => {
    await screen.unmount();
    forgetTabRequests();
  });
  const field = screen.getByRole('textbox', { name: 'Draft' });
  await field.fill('Unsent');
  await screen.rerender(<DraftField owner={owner} signedOut />);
  await expect.element(screen.getByRole('textbox', { name: 'Signed out' })).toHaveValue('');
  announceLibraryChange('rent', null);
  await screen.rerender(<DraftField owner={owner} />);
  await expect.element(field).toBeDisabled();
  expect(sessionStorage.getItem(key('rent'))).toBeNull();
});

it('the row indicator stays square and shows sharing without moving Send in a narrow composer', async () => {
  const studio = await panel();
  await goToStep(studio, 'Data');
  await button(studio, 'Model: test-model').click();
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('DeepSeek: DeepSeek Fast');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(button(studio, 'Model: DeepSeek: DeepSeek Fast')).toBeVisible();
  const edge = studio.getByRole('separator', { name: 'Resize assistant' });
  await edge.element().focus();
  await studio.userEvent.keyboard('{Home}');
  const off = button(studio, 'What is sent: Rows off');
  await expect.element(off).toBeVisible();
  await document.fonts.ready;
  const send = button(studio, 'Send');
  const position = send.element().getBoundingClientRect();
  const background = getComputedStyle(off.element()).backgroundColor;
  const options = await openSentOptions(studio);
  await options.getByText('Send rows for this chart', { exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  const on = button(studio, 'What is sent: Rows on for this chart');
  await expect.element(on).toHaveFocus();
  const icon = on.element().getBoundingClientRect();
  expect(icon.width).toBe(icon.height);
  expect(icon.y).toBe(position.y);
  expect(send.element().getBoundingClientRect().toJSON()).toEqual(position.toJSON());
  expect(getComputedStyle(on.element()).backgroundColor).not.toBe(background);
  await expect
    .element(studio.getByRole('tooltip'))
    .toHaveTextContent('What is sent: Rows on for this chart');
});

it('Replace preserves an edited OpenData question without sending it or binding it to the replacement', async () => {
  const { studio, model } = await findDataScenario('plan');
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await button(studio, 'Use this data').click();
  await expect.element(request).toHaveValue(QUESTION);
  const prior = structuredClone(model.bodies);
  await request.fill('How did rent change each year?');
  await paste(document.body, 'State,Rent\nOregon,1400\nOhio,1200');
  await studio
    .getByRole('dialog')
    .getByRole('button', { name: 'Replace data', exact: true })
    .click();
  await expect
    .element(studio.getByText('Data changed: 9 rows to 2 rows.', { exact: true }))
    .toBeVisible();
  await expect.element(request).toHaveValue('How did rent change each year?');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(request).toHaveValue('How did rent change each year?');
  expect(model.bodies).toEqual(prior);
});
