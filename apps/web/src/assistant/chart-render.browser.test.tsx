/** Real chart mounts through the assistant panel, with only the upstream provider recorded. */
import { SOCIAL_TARGETS } from '@openstudio/core/social-sizes';
import { afterEach, beforeAll, expect, it } from 'vitest';
import {
  connectEndpoint,
  openSentOptions,
  seeSentPreview,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { type ModelBody, modelText, modelTools, stubCustomModel } from '../test/network/models';
import { renderStudio } from '../test/studio';
import type { Studio } from '../test/visualize-step';
import { held } from './conversation.test-support';
import { forgetKey } from './keys/vault';

afterEach(() => forgetKey('custom'));
beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

const share = 'Share images for this chart';
const render = (input: unknown) => () => modelTools([{ name: 'render_chart', input }]);

async function enable(studio: Studio) {
  const options = await openSentOptions(studio);
  await expect.element(options.getByRole('switch', { name: share })).not.toBeChecked();
  await options.getByText(share).click();
  await expect.element(options.getByRole('switch', { name: share })).toBeChecked();
  await expect
    .element(options.getByRole('switch', { name: 'Send rows for this chart' }))
    .not.toBeChecked();
  await studio.userEvent.keyboard('{Escape}');
}

async function send(studio: Studio, request: string) {
  await studio.getByRole('textbox', { name: 'Request', exact: true }).fill(request);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
}
function toolText(body: ModelBody) {
  return body.messages.findLast((m) => m.role === 'tool')?.content;
}

it('explains why turning off image sharing stops the reply', async () => {
  const live = held();
  stubCustomModel([live.response]);
  const studio = await renderStudio();
  await connectEndpoint(studio);
  await enable(studio);
  await send(studio, 'Review this');
  await expect.element(studio.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  const options = await openSentOptions(studio);
  await options.getByText(share).click();
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(studio.getByRole('log'))
    .toHaveTextContent(
      'Review thisStopped because image sharing was turned off. Nothing changed.Edit requestTry again',
    );
});

it('withholds both formats by default even when the endpoint asks for them', async () => {
  const { bodies } = stubCustomModel([
    render({ format: 'both' }),
    () => modelText('No picture shared.'),
  ]);
  const studio = await renderStudio();
  await connectEndpoint(studio);
  await send(studio, 'Review this');
  await expect.element(studio.getByText('No picture shared.')).toBeVisible();
  expect(bodies[0].tools.map((t) => t.function.name)).not.toContain('render_chart');
  expect(JSON.stringify(bodies[1])).not.toMatch(/data:image|<svg/);
  expect(toolText(bodies[1])).toMatch(
    /unavailable|unknown|not available|not a tool|not recognized/i,
  );
});

it('previews the actual tool, sends both formats for one turn and draws fresh SVG after an edit', async () => {
  const { bodies } = stubCustomModel([
    render({ format: 'both' }),
    () => modelTools([{ name: 'text_set', input: { key: 'title', text: 'Updated ``` title' } }]),
    render({ format: 'svg' }),
    () => modelText('Verified the result.'),
  ]);
  const studio = await renderStudio();
  await connectEndpoint(studio);
  await enable(studio);
  await studio
    .getByRole('textbox', { name: 'Request', exact: true })
    .fill('Review, edit and verify');
  await seeSentPreview(studio);
  const region = studio.getByRole('region', { name: 'Request body', exact: true });
  await expect.element(region).toBeVisible();
  const preview = JSON.parse(region.element().textContent ?? '');
  await studio.getByRole('button', { name: 'Close', exact: true }).click();
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.getByText('Verified the result.')).toBeVisible();
  expect(bodies[0]).toEqual(preview);
  expect(bodies[0].tools.find((t) => t.function.name === 'render_chart')?.function).toMatchObject({
    parameters: { properties: { format: { enum: ['png', 'svg', 'both'] } } },
  });
  expect(toolText(bodies[1])).toContain('<svg');
  expect(JSON.stringify(bodies[1].messages)).toContain('data:image/png;base64,iVBOR');
  expect(JSON.stringify(bodies[2].messages)).not.toMatch(/data:image|<svg/);
  expect(toolText(bodies[3])).toMatch(/````svg\n[\s\S]*Updated ``` title[\s\S]*\n````$/);
  expect(JSON.stringify(bodies[3].messages)).not.toContain('data:image');
});

it('refuses malformed requests and unavailable sizes without leaking a rendering', async () => {
  const { bodies } = stubCustomModel([
    render({ format: 'vector' }),
    render({ format: 'png', targetId: 'unknown' }),
    () => modelText('Please select a size.'),
  ]);
  const studio = await renderStudio();
  await connectEndpoint(studio);
  await enable(studio);
  await send(studio, 'Try these');
  await expect.element(studio.getByText('Please select a size.')).toBeVisible();
  expect(toolText(bodies[1])).toContain('Choose png, svg or both');
  expect(toolText(bodies[2])).toContain('Choose a listed size');
  expect(JSON.stringify(bodies)).not.toMatch(/data:image|<svg/);
});

it('limits changes to checked sizes, renders the adjusted size and undoes it', async () => {
  const [target, other] = SOCIAL_TARGETS;
  const setLegend = (size: typeof target) => () =>
    modelTools([{ name: 'social_setLegendPosition', input: { target: size, position: 'bottom' } }]);
  const { bodies } = stubCustomModel([
    setLegend(other),
    setLegend(target),
    render({ format: 'svg', targetId: target.id }),
    () => modelText('Checked the legend.'),
  ]);
  const studio = await renderStudio({ hash: '#/publish' });
  await studio.getByRole('radiogroup', { name: 'Image output' }).getByText('Social sizes').click();
  await connectEndpoint(studio);
  await enable(studio);
  await studio.getByRole('button', { name: 'Review sizes with assistant' }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toHaveFocus();
  await send(studio, 'Move the legend below');
  await expect.element(studio.getByText('Checked the legend.')).toBeVisible();
  const names = bodies[0].tools.map((t) => t.function.name);
  expect(names).toContain('social_setLegendPosition');
  expect(names).not.toContain('text_set');
  expect(toolText(bodies[1])).toContain('Choose a selected size');
  expect(toolText(bodies[3])).toContain('<svg');
  await expect.element(studio.getByText('1080 by 1350 · 1 adjustment')).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).first().click();
  await expect.element(studio.getByText('1080 by 1350 · Global')).toBeVisible();
});

it('lets the author switch from size placement to a shared edit from the assistant', async () => {
  const { bodies } = stubCustomModel([
    () => modelTools([{ name: 'text_set', input: { key: 'title', text: 'City enrollment' } }]),
    () => modelText('Updated the shared title.'),
  ]);
  const studio = await renderStudio({ hash: '#/visualize/refine' });
  await studio.getByText('Social', { exact: true }).click();
  await connectEndpoint(studio);
  await studio.getByRole('button', { name: 'Edit shared chart' }).click();
  await send(studio, 'Shorten the title');
  await expect
    .element(studio.getByRole('button', { name: 'City enrollment, document menu' }))
    .toBeVisible();
  expect(bodies[0].tools.map((t) => t.function.name)).not.toContain('render_chart');
});

it('opens a scoped review over an unfinished shared request and restores that draft after sending', async () => {
  const { bodies } = stubCustomModel([() => modelText('Reviewed the selected sizes.')]);
  const studio = await renderStudio({ hash: '#/publish' });
  await studio.getByRole('radiogroup', { name: 'Image output' }).getByText('Social sizes').click();
  await connectEndpoint(studio);
  const field = studio.getByRole('textbox', { name: 'Request', exact: true });
  await field.fill('Rewrite my chart title');
  await studio.getByRole('button', { name: 'Review sizes with assistant' }).click();
  await expect.element(studio.getByRole('button', { name: 'Back to draft' })).toBeVisible();
  await studio.getByText(share, { exact: true }).click();
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.getByText('Reviewed the selected sizes.')).toBeVisible();
  expect(bodies[0].messages.at(-1)?.content).toContain('Review Instagram portrait');
  expect(bodies[0].tools.map((t) => t.function.name)).not.toContain('text_set');
  await expect.element(field).toHaveValue('Rewrite my chart title');
});

it('editing a failed size review sends only the selected size tools again', async () => {
  const { bodies } = stubCustomModel([
    () => Response.json({ error: { message: 'Invalid request' } }, { status: 400 }),
    () => modelText('Checked again.'),
  ]);
  const studio = await renderStudio({ hash: '#/publish' });
  await studio.getByRole('radiogroup', { name: 'Image output' }).getByText('Social sizes').click();
  await connectEndpoint(studio);
  await enable(studio);
  await studio.getByRole('button', { name: 'Review sizes with assistant' }).click();
  const scope = studio.getByText('Reviewing selected sizes', { exact: true });
  await expect.element(scope).toBeVisible();
  await send(studio, 'Move the legend below');
  await studio.getByRole('button', { name: 'Edit request', exact: true }).click();
  await expect.element(scope).toBeVisible();
  await send(studio, 'Move the legend above');
  await expect.element(studio.getByText('Checked again.', { exact: true })).toBeVisible();
  expect(bodies[1].tools.map((tool) => tool.function.name).sort()).toEqual([
    'compare_values',
    'compute_rows',
    'render_chart',
    'social_reset',
    'social_setLegendPosition',
    'social_setNoteOffset',
    'suggest_text',
  ]);
});
