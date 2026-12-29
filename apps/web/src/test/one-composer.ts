/** Real network fixtures and accessible panel assertions for the single composer. */
import { expect } from 'vitest';
import { openProviderMenu } from './assistant';
import {
  buildFindDataChart,
  findDataKeys,
  proposalAnswers,
  RESULT,
  sendFindData,
} from './find-data';
import { answerHosts, hostIn, modelText, modelTools, stubFindDataModel } from './network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData, untilAborted } from './opendata';
import type { Studio } from './visualize-step';

const TITLES = ['Comparison', 'Ranking', 'Table'];
const CAPTIONS = ['Compares companies', 'Ranks companies', 'Lists companies'];
/** Replies with three complete candidates and the final model text. */
export function candidates() {
  return [
    () =>
      modelTools(
        TITLES.flatMap((title, index) => [
          { name: 'start_candidate', input: { title, caption: CAPTIONS[index] } },
          { name: 'text_set', input: { key: 'title', text: title } },
        ]),
      ),
    () => modelText('Choose a chart.'),
  ];
}

/** Provides discovery and real query-result wire data at the external service boundary. */
export function openData() {
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
}

/** Checks all request textboxes and that the composer ends the panel. */
export async function singleRequest(studio: Studio, visible: boolean, connected: boolean) {
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  if (visible) await expect.element(request).toBeVisible();
  else await expect.element(request).not.toBeInTheDocument();
  const expected = visible ? ['Request'] : [];
  if (panel.getByRole('textbox', { name: 'Spend limit in US dollars', exact: true }).query())
    expected.unshift('Spend limit in US dollars');
  expect(
    panel
      .getByRole('textbox')
      .elements()
      .map((field) => field.getAttribute('aria-label')),
  ).toEqual(expected);
  if (visible) {
    const composer = panel.getByRole('region', { name: 'Assistant request', exact: true });
    const controls = panel
      .getByRole('button')
      .elements()
      .filter((button) =>
        Boolean(
          request.element().compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      );
    expect(controls.map((control) => composer.element().contains(control))).toEqual(
      controls.map(() => true),
    );
    if (connected) {
      await expect
        .element(composer.getByRole('button', { name: 'Model: test-model', exact: true }))
        .toBeVisible();
      const provider = await openProviderMenu(studio);
      await expect
        .element(provider.getByText('Custom endpoint key ••••-key, this tab only', { exact: true }))
        .toBeVisible();
      await studio.userEvent.keyboard('{Escape}');
    }
  }
}

/** Connects an OpenRouter model with a name wider than the compact trigger. */
export async function listedModel() {
  const { onTestFinished } = await import('vitest');
  const { forgetKey } = await import('../assistant/keys/vault');
  const { renderStudio } = await import('./studio');
  const name = 'A deliberately long provider model name for a compact composer';
  await forgetKey('openrouter');
  answerHosts(hostIn('openrouter.ai'), async (request) => {
    if (request.url.endsWith('/key')) return Response.json({ data: { label: 'test' } });
    if (request.url.endsWith('/models'))
      return Response.json({ data: [{ id: 'test/model', name, supported_parameters: ['tools'] }] });
    return modelText('Ready.');
  });
  onTestFinished(async () => {
    await forgetKey('openrouter');
  });
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('button', { name: 'Paste a key', exact: true }).click();
  await studio.getByLabelText('OpenRouter key', { exact: true }).fill('sk-or-v1-test0000');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  const trigger = studio.getByRole('button', { name: `Model: ${name}`, exact: true });
  await studio.getByRole('button', { name: 'Model: Choose a model', exact: true }).click();
  await studio.getByRole('listbox').getByRole('option', { name, exact: true }).click();
  await expect.element(trigger).toBeVisible();
  return { studio, trigger, name };
}

/** Asserts the complete compact action row, frame, focus and tooltip presentation. */
export async function assertComposerFrame(studio: Studio) {
  const composer = studio.getByRole('region', { name: 'Assistant request' });
  const request = composer.getByRole('textbox', { name: 'Request', exact: true });
  expect(
    composer
      .getByRole('button')
      .elements()
      .map((button) => button.getAttribute('aria-label')),
  ).toEqual(['Model: test-model', 'What is sent: no rows', 'Suggest from this request', 'Send']);
  await expect.element(composer).toHaveTextContent('Compare revenue across companiestest-model');
  const field = getComputedStyle(request.element());
  expect([
    field.borderTopWidth,
    field.borderRightWidth,
    field.borderBottomWidth,
    field.borderLeftWidth,
    field.outlineStyle,
  ]).toEqual(['0px', '0px', '0px', '0px', 'none']);
  const box = getComputedStyle(composer.element());
  expect([
    box.borderTopWidth,
    box.borderRightWidth,
    box.borderBottomWidth,
    box.borderLeftWidth,
  ]).toEqual(['1px', '1px', '1px', '1px']);
  expect(box.backgroundColor).toBe(
    getComputedStyle(studio.getByRole('region', { name: 'Assistant', exact: true }).element())
      .backgroundColor,
  );
  expect(box.outlineStyle).toBe('solid');
  await studio.userEvent.tab();
  for (const label of ['What is sent', 'Suggest from this request', 'Send']) {
    await studio.userEvent.tab();
    await expect.element(studio.getByRole('tooltip')).toHaveTextContent(label);
  }
  expect(
    getComputedStyle(composer.getByRole('button', { name: 'Send', exact: true }).element())
      .backgroundColor,
  ).not.toBe(box.backgroundColor);
}

/** Returns a provider reply with an explicit billed cost. */
export async function replyWithCost() {
  const response = modelText('Ready.');
  const frames = await response.text();
  return new Response(
    frames.replace(
      'data: [DONE]',
      'data: {"choices":[],"usage":{"prompt_tokens":5,"completion_tokens":3,"cost":0.125}}\n\ndata: [DONE]',
    ),
    { headers: response.headers },
  );
}

/** Waits until all three candidates can be picked through their visible group. */
export async function readyCandidates(studio: Studio) {
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Suggested charts' })
        .getByRole('button', { name: 'Table', exact: true }),
    )
    .toBeEnabled();
}

/** Reaches a find-data state through discovery, using only external service responses. */
export async function findDataScenario(
  state: 'OpenData setup' | 'model setup' | 'waiting' | 'running' | 'plan' | 'reply' | 'error',
) {
  await findDataKeys({ openData: state !== 'OpenData setup', model: state !== 'model setup' });
  const model = stubFindDataModel(
    state === 'running'
      ? [(_body, signal) => untilAborted(signal)]
      : state === 'error'
        ? [() => Response.json({ error: { message: 'No credits' } }, { status: 402 })]
        : state === 'reply'
          ? [() => modelText('No matching data. Ask about states.')]
          : proposalAnswers(),
  );
  openData();
  const studio = await buildFindDataChart();
  if (!state.endsWith('setup') && state !== 'waiting') await sendFindData(studio);
  return { studio, model };
}

/** Sends a brief through the composer rather than exploring the default ideas. */
export async function suggestFromRequest(studio: Studio) {
  await studio
    .getByRole('textbox', { name: 'Request', exact: true })
    .fill('Show how revenue compares across companies');
  await studio.getByRole('button', { name: 'Suggest from this request', exact: true }).click();
}
