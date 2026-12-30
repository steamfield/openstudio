/** Drives publish checks into the real assistant composer and inspects provider requests. */

import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { buildAssistantContext, renderContext } from '@openstudio/core/assistant/context';
import { newProject, parseProject, type StudioProject } from '@openstudio/core/project';
import { ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { afterEach, expect, it } from 'vitest';
import { announceKeyChange } from '../../assistant/key-present';
import { forgetKey } from '../../assistant/keys/vault';
import { openStore } from '../../store/open-store';
import { closePanel, forgetProvider, openSentOptions } from '../../test/assistant';
import { saveStatus } from '../../test/autosave';
import { holdChartLock } from '../../test/chart-lock';
import { stubCustomModel } from '../../test/network/models';
import { typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { goToStep, type Studio } from '../../test/visualize-step';

const OUTSIDE = '3 points fall outside the Y axis.';
const ADVICE = 'Alt text is automatic. Write one in Annotate.';
const FIX = { name: 'Fix with assistant', exact: true, includeHidden: true };

interface ProviderBody {
  tools: { function: { name: string } }[];
  messages: { role: string; content: string }[];
}

afterEach(async () => {
  await forgetKey('custom');
  announceKeyChange(false);
});

function provider() {
  const exchange = title.exchanges[1];
  return stubCustomModel<ProviderBody>([], {
    rest: () =>
      sseResponse(
        exchange.events.map(({ frame }) => frame),
        exchange.status,
      ),
  }).bodies;
}

async function connect(studio: Studio) {
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://assistant.test/v1');
  await studio.getByLabelText('Key, if it needs one', { exact: true }).fill('FAKE-5C-TEST-KEY');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await closePanel(studio);
}

function checks(studio: Studio) {
  return studio.getByRole('region', { name: 'Checks', exact: true, includeHidden: true });
}

function checkRow(studio: Studio, message: string) {
  return checks(studio).getByRole('listitem', { includeHidden: true }).filter({ hasText: message });
}

function sentRequests(bodies: ProviderBody[]) {
  return bodies.map(
    (body) => body.messages.filter((message) => message.role === 'user').at(-1)?.content,
  );
}

function expectedMessage(
  project: StudioProject,
  request: string,
  checks?: string[],
  sendRows = true,
) {
  return `${renderContext(buildAssistantContext(project, { sendRows, checks }))}\n\nAuthor request:\n${request}`;
}

/** Opens Publish on the sample with a range edit that pushes 3 points outside the Y axis. */
async function publishWithChecks() {
  const bodies = provider();
  const studio = await renderStudio();
  await typeNumber(studio, 'Range maximum', '500');
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await expect.element(checkRow(studio, OUTSIDE)).toBeVisible();
  return { studio, bodies };
}

/** Leaves the chart for the library and reopens it on Publish, returning the project as saved. */
async function reopenSaved(studio: Studio) {
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const { store } = await openStore();
  const [chart] = await store.list();
  await studio.getByRole('link', { name: chart.title, exact: true }).click();
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  const record = await store.get(chart.id);
  if (!record) throw new Error('Expected the saved chart.');
  return parseProject(record.body);
}

it('each check offers Fix with assistant, described by its check, only once the assistant is connected', async () => {
  const { studio } = await publishWithChecks();
  await expect.element(checks(studio).getByRole('button', FIX)).not.toBeInTheDocument();
  await connect(studio);
  for (const message of [OUTSIDE, ADVICE]) {
    await expect.element(checkRow(studio, message).getByRole('button', FIX)).toBeVisible();
    await expect
      .element(checkRow(studio, message).getByRole('button', FIX))
      .toHaveAccessibleDescription(message);
  }
});

it('Fix with assistant opens the panel with its check as the focused request and sends nothing', async () => {
  const { studio, bodies } = await publishWithChecks();
  await connect(studio);
  await checkRow(studio, OUTSIDE).getByRole('button', FIX).click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeVisible();
  await expect.element(request).toHaveValue(OUTSIDE);
  await expect.element(request).toHaveFocus();
  expect(bodies).toEqual([]);
});

it('an edited check request keeps its draft across reopening and sends its check once', async () => {
  const { studio, bodies } = await publishWithChecks();
  const project = await reopenSaved(studio);
  await connect(studio);
  await checkRow(studio, OUTSIDE).getByRole('button', FIX).click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue(OUTSIDE);
  await request.fill('Explain this check before changing anything.');
  const options = await openSentOptions(studio);
  await options.getByText('Send rows for this chart', { exact: true }).click();
  await expect
    .element(options.getByRole('switch', { name: 'Send rows for this chart' }))
    .toBeChecked();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(request).toHaveValue('Explain this check before changing anything.');
  await closePanel(studio);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(request).toHaveValue('Explain this check before changing anything.');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('log', { name: 'Conversation' }))
    .toHaveAttribute('aria-busy', 'false');
  await expect.element(request).toHaveValue('');
  // The next request follows the first on purpose: the check context must not outlive its send.
  await request.fill('Now explain the data.');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('log', { name: 'Conversation' }))
    .toHaveAttribute('aria-busy', 'false');
  expect(sentRequests(bodies)).toEqual([
    expectedMessage(project, 'Explain this check before changing anything.', [OUTSIDE]),
    expectedMessage(project, 'Now explain the data.'),
  ]);
  expect(sentRequests(bodies)[1]).not.toMatch(/^Checks:\n/m);
  expect(
    bodies[1].messages.filter(({ role }) => role === 'user').map(({ content }) => content),
  ).toEqual([sentRequests(bodies)[0], sentRequests(bodies)[1]]);
});

it('Fix on another check replaces the request and sends that check', async () => {
  const { studio, bodies } = await publishWithChecks();
  const project = await reopenSaved(studio);
  await connect(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await checkRow(studio, OUTSIDE).getByRole('button', FIX).click();
  await expect.element(request).toHaveValue(OUTSIDE);
  await expect.element(request).toHaveFocus();
  await closePanel(studio);
  await checkRow(studio, ADVICE).getByRole('button', FIX).click();
  await expect.element(request).toHaveValue(ADVICE);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('log', { name: 'Conversation' }))
    .toHaveAttribute('aria-busy', 'false');
  // Rows stay unsent here: only the author's switch in the sent options sends them.
  expect(sentRequests(bodies)).toEqual([expectedMessage(project, ADVICE, [ADVICE], false)]);
});

it('forgetting the provider removes every Fix with assistant button', async () => {
  const { studio } = await publishWithChecks();
  await connect(studio);
  await expect.element(checkRow(studio, ADVICE).getByRole('button', FIX)).toBeVisible();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await forgetProvider(studio);
  await closePanel(studio);
  await expect.element(checks(studio).getByRole('button', FIX)).not.toBeInTheDocument();
});

it('an outside file change keeps the edited request draft and clears its check context', async () => {
  const bodies = provider();
  const studio = await renderStudio({
    store: 'local',
    hash: '#/publish',
    viewport: { width: 1440, height: 900 },
  });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await connect(studio);
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const { store } = await openStore();
  const [chart] = await store.list();
  const record = await store.get(chart.id);
  if (!record || !studio.local) throw new Error('Expected a saved chart in a local server.');
  const project = parseProject(record.body);
  await checkRow(studio, ADVICE).getByRole('button', FIX).click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue(ADVICE);
  await request.fill('Keep my question about the chart.');
  const outside = {
    ...project,
    spec: { ...project.spec, chrome: { ...project.spec.chrome, title: 'Outside edit' } },
  };
  await studio.local.writeFile(`charts/${chart.id}.studio.json`, JSON.stringify(outside, null, 2));
  expect((await studio.local.request('/charts')).status).toBe(200);
  await expect
    .element(studio.getByRole('button', { name: 'Outside edit, document menu', exact: true }))
    .toBeVisible();
  await expect.element(request).toHaveValue('Keep my question about the chart.');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('log', { name: 'Conversation' }))
    .toHaveAttribute('aria-busy', 'false');
  expect(sentRequests(bodies)).toEqual([
    expectedMessage(outside, 'Keep my question about the chart.', undefined, false),
  ]);
});

it('a table check opens the assistant with the same sentence the check displays', async () => {
  provider();
  const studio = await renderStudio({ project: newProject(ratesTable), hash: '#/publish' });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await connect(studio);
  const row = checks(studio).getByRole('listitem');
  const sentence = row.getByText(
    'Check this map or table at each preview size and try navigating it with the keyboard.',
  );
  await expect.element(sentence).toBeVisible();
  const message = sentence.element().textContent;
  await row.getByRole('button', FIX).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(message);
});

it('a viewer has no fix buttons even while a key is present', async () => {
  provider();
  const studio = await renderStudio({ hash: '#/publish' });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await connect(studio);
  await expect.element(checkRow(studio, ADVICE).getByRole('button', FIX)).toBeVisible();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const { store } = await openStore();
  const [chart] = await store.list();
  await holdChartLock(chart.id);
  await studio.getByRole('link', { name: chart.title, exact: true }).click();
  await goToStep(studio, 'Publish');
  await expect.element(studio.getByText(/This chart is open in another tab/)).toBeVisible();
  // A viewer's inspector is inert, so the Checks disclosure stays closed.
  await expect.element(checks(studio).getByText(ADVICE, { exact: true })).toBeInTheDocument();
  await expect.element(checks(studio).getByRole('button', FIX)).not.toBeInTheDocument();
});

it('drafts a review of just the checked social sizes without sending or changing the chart', async () => {
  const bodies = provider();
  const studio = await renderStudio({ hash: '#/publish' });
  await connect(studio);
  await studio.getByRole('radiogroup', { name: 'Image output' }).getByText('Social sizes').click();
  const review = studio.getByRole('button', { name: 'Review sizes with assistant' });
  await studio
    .getByRole('group', { name: 'Image', exact: true })
    .getByText('Instagram portrait', { exact: true })
    .click();
  await expect.element(review).toBeDisabled();
  await studio
    .getByRole('group', { name: 'Image', exact: true })
    .getByText('Instagram square', { exact: true })
    .click();
  await studio
    .getByRole('group', { name: 'Image', exact: true })
    .getByText('LinkedIn landscape', { exact: true })
    .click();
  await review.click();
  const draft = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(draft).toHaveFocus();
  await expect
    .element(draft)
    .toHaveValue(
      'Review Instagram square (1080 by 1080 px) and LinkedIn landscape (1200 by 628 px). Render each size and check for clipping and overlap. Adjust notes and legends for that size only, then recheck. If images are off, give me a checklist.',
    );
  await expect.element(studio.getByRole('region', { name: 'Next step' })).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('switch', { name: 'Share images for this chart' }))
    .not.toBeChecked();
  expect(bodies).toEqual([]);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

it.each([false, true])(
  'a device check keeps shared edits in Social sizes with image sharing %s',
  async (sharing) => {
    const { studio, bodies } = await publishWithChecks();
    await connect(studio);
    await studio
      .getByRole('radiogroup', { name: 'Image output' })
      .getByText('Social sizes')
      .click();
    await checkRow(studio, OUTSIDE).getByRole('button', FIX).click();
    await expect
      .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
      .toHaveValue(OUTSIDE);
    if (sharing) {
      const options = await openSentOptions(studio);
      await options.getByText('Share images for this chart').click();
      await studio.userEvent.keyboard('{Escape}');
    }
    await studio.getByRole('button', { name: 'Send', exact: true }).click();
    await expect
      .element(studio.getByRole('log', { name: 'Conversation' }))
      .toHaveAttribute('aria-busy', 'false');
    const tools = bodies[0].tools.map((t) => t.function.name);
    expect(tools).toContain('text_set');
    expect(tools).not.toContain('social_setNoteOffset');
    expect(tools.includes('render_chart')).toBe(sharing);
  },
);
