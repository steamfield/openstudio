/** Exercises failed, refused and limited suggestion runs and the shared suggestion draft. */

import auth from '@openstudio/assistant/test/recordings/openai/acceptance-http-401.json';
import length from '@openstudio/assistant/test/recordings/openai/length.json';
import candidates from '@openstudio/assistant/test/recordings/openai/session-candidates.json';
import type { RecordedExchange } from '@openstudio/assistant/test/sse';
import { afterEach, expect, it, vi } from 'vitest';
import { modelTools, stubCustomModel } from '../test/network/models';
import { suggestFromRequest } from '../test/one-composer';
import { renderStudio } from '../test/studio';
import { readDocument } from '../test/visualize-step';
import { announceKeyChange } from './key-present';
import { forgetKey, getKey } from './keys/vault';
import {
  CAPTIONS,
  connect,
  HEADING,
  provider,
  REQUEST,
  TITLES,
} from './new-chart-suggest.test-support';

/** A documented OpenAI turn with two model sequencing errors. */
function failedTurn(): RecordedExchange {
  const event = (choices: unknown[]) => ({
    frame: `data: ${JSON.stringify({
      id: 'chatcmpl-failed',
      object: 'chat.completion.chunk',
      created: 1796140900,
      model: 'test-model',
      choices,
    })}\n\n`,
  });
  return {
    ...candidates.exchanges[0],
    events: [
      event([
        {
          index: 0,
          delta: {
            role: 'assistant',
            tool_calls: [0, 1].map((index) => ({
              index,
              id: `bad${index}`,
              type: 'function',
              function: {
                name: 'start_candidate',
                arguments: JSON.stringify({ title: '', caption: 'Compare revenue' }),
              },
            })),
          },
          finish_reason: null,
        },
      ]),
      event([{ index: 0, delta: {}, finish_reason: 'tool_calls' }]),
      { frame: 'data: [DONE]\n\n' },
    ],
  };
}

afterEach(async () => {
  await forgetKey('custom');
  announceKeyChange(false);
  vi.restoreAllMocks();
});

it('A refused pick explains the mismatch and offers Suggest again', async () => {
  provider([...candidates.exchanges, ...candidates.exchanges]);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggestFromRequest(studio);
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: TITLES[2], exact: true })).toBeEnabled();
  await studio
    .getByRole('button', { name: 'company column, Text. Open column menu', exact: true })
    .click();
  await studio.getByRole('menuitem', { name: /^Rename/ }).click();
  const dialog = studio.getByRole('dialog', { name: /^Rename/ });
  await dialog.getByRole('textbox').fill('Business');
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
  const before = await readDocument(studio);
  await group.getByRole('button', { name: TITLES[2], exact: true }).click();
  const notice = studio.getByRole('region', { name: 'Chart suggestions' }).getByRole('status');
  await expect
    .element(notice.getByText('This suggestion no longer fits the data', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      notice.getByText('“company” is not in the table. Choose a column in the table to edit.', {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(await readDocument(studio)).toEqual(before);
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Rename company to Business');
  await notice.getByRole('button', { name: 'Suggest again', exact: true }).click();
  await expect.element(group.getByRole('button', { name: TITLES[2], exact: true })).toBeEnabled();
  await expect.element(notice).not.toBeInTheDocument();
});

it('A failed suggestion run offers Try again above the list', async () => {
  provider([candidates.exchanges[0], failedTurn(), ...candidates.exchanges]);
  const studio = await renderStudio({ hash: '#/data' });
  const before = await readDocument(studio);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggestFromRequest(studio);
  const region = studio.getByRole('region', { name: 'Chart suggestions' });
  const notice = region.getByRole('alert');
  await expect.element(notice.getByText("Couldn't suggest charts", { exact: true })).toBeVisible();
  await expect.element(notice.getByText('Your chart is unchanged.', { exact: true })).toBeVisible();
  const retry = notice.getByRole('button', { name: 'Try again', exact: true });
  await expect.element(retry).toBeEnabled();
  const group = region.getByRole('group', { name: 'Suggested charts' });
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual([`${TITLES[0]}${CAPTIONS[0]}`]);
  expect(retry.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
    group.element().getBoundingClientRect().top,
  );
  expect(await readDocument(studio)).toEqual(before);
  await studio.getByRole('button', { name: 'Edit request', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: HEADING })).toHaveValue(REQUEST);
  await retry.click();
  await expect.element(group.getByRole('button', { name: TITLES[2], exact: true })).toBeEnabled();
  await expect.element(notice).not.toBeInTheDocument();
});

it("A failed run's model text is under Details", async () => {
  provider([failedTurn()]);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggestFromRequest(studio);
  const notice = studio.getByRole('region', { name: 'Chart suggestions' }).getByRole('alert');
  await expect.element(notice.getByText("Couldn't suggest charts", { exact: true })).toBeVisible();
  await expect.element(notice.getByText('Your chart is unchanged.', { exact: true })).toBeVisible();
  const details = notice.getByRole('button', { name: 'Details', exact: true });
  await expect.element(details).toHaveAttribute('aria-expanded', 'false');
  await expect
    .element(notice.getByText('“title” must be 1 to 80 characters; it has 0.', { exact: true }))
    .not.toBeVisible();
  await details.click();
  await expect
    .element(notice.getByText('“title” must be 1 to 80 characters; it has 0.', { exact: true }))
    .toHaveTextContent('“title” must be 1 to 80 characters; it has 0.');
});

it('shows the session limit message and allows a new suggestion run', async () => {
  provider([...length.exchanges, ...candidates.exchanges]);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggestFromRequest(studio);
  const message = studio.getByText(
    'The assistant reached its limit before finishing. Only the charts it finished are shown.',
    { exact: true },
  );
  await expect.element(message).toBeVisible();
  const draft = studio.getByRole('textbox', { name: HEADING, exact: true });
  await draft.fill('Show changes over time');
  await studio.getByRole('button', { name: 'Dismiss notification', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Chart suggestions' }))
    .not.toBeInTheDocument();
  await expect.element(draft).toHaveValue('Show changes over time');
  await expect.element(draft).toHaveFocus();
  await expect
    .element(studio.getByRole('group', { name: 'Suggested charts' }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await studio.getByRole('textbox', { name: HEADING, exact: true }).fill(REQUEST);
  await studio
    .getByRole('region', { name: 'Assistant request', exact: true })
    .getByRole('button', { name: 'Suggest from this request', exact: true })
    .click();
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Suggested charts' })
        .getByRole('button', { name: TITLES[2], exact: true }),
    )
    .toBeEnabled();
  await expect.element(message).not.toBeInTheDocument();
});

it('keeps finished candidates pickable after an auth error and explains that new suggestions need a connection', async () => {
  provider([candidates.exchanges[0], ...auth.exchanges]);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio, true);
  await suggestFromRequest(studio);
  const entry = studio.getByRole('region', { name: 'Chart suggestions' });
  await expect.poll(() => getKey('custom')).toBeNull();
  await expect
    .element(entry.getByRole('textbox', { name: HEADING, exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(entry.getByText('Connect a provider to suggest charts.', { exact: true }))
    .toBeVisible();
  await expect
    .element(entry.getByRole('button', { name: 'Suggest from this request', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(entry.getByRole('alert'))
    .toHaveTextContent(
      'Custom endpoint no longer accepts this key. Sign in again or paste a new key.',
    );
  const group = entry.getByRole('group', { name: 'Suggested charts' });
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual([`${TITLES[0]}${CAPTIONS[0]}`]);
  const pick = group.getByRole('button', { name: TITLES[0], exact: true });
  await expect.element(pick).toBeEnabled();
  await pick.click();
  await expect
    .element(studio.getByRole('link', { name: 'Visualize', exact: true }))
    .toHaveAttribute('aria-current', 'step');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Assistant: Revenue by company');
});

it('Shift+Enter and IME composition keep the shared suggestion draft editable', async () => {
  provider();
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  const request = studio.getByRole('textbox', { name: HEADING, exact: true });
  await expect.element(request).not.toHaveAccessibleDescription();
  await request.fill('Compare revenue');
  await studio.userEvent.keyboard('{Shift>}{Enter}{/Shift}');
  await studio.userEvent.keyboard('across companies');
  await expect.element(request).toHaveValue('Compare revenue\nacross companies');
  request.element().dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    }),
  );
  request
    .element()
    .dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true, cancelable: true }),
    );
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Assistant request', exact: true })
        .getByRole('button', { name: 'Suggest from this request', exact: true }),
    )
    .toBeEnabled();
  await studio
    .getByRole('region', { name: 'Assistant request', exact: true })
    .getByRole('button', { name: 'Suggest from this request', exact: true })
    .click();
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: TITLES[2], exact: true })).toBeEnabled();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(TITLES.map((title, index) => `${title}${CAPTIONS[index]}`));
  await expect.element(request).toHaveFocus();
});

it('dismissing a warning keeps the finished suggestions pickable', async () => {
  provider([candidates.exchanges[0], ...length.exchanges]);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggestFromRequest(studio);
  const section = studio.getByRole('region', { name: 'Chart suggestions' });
  const warning = section.getByRole('status');
  await expect.element(warning.getByText(/reached its limit/)).toBeVisible();
  await warning.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect.element(warning).not.toBeInTheDocument();
  const choices = section.getByRole('group', { name: 'Suggested charts' });
  expect(
    choices
      .getByRole('button')
      .elements()
      .map((choice) => choice.textContent),
  ).toEqual([TITLES[0] + CAPTIONS[0]]);
  await choices.getByRole('button', { name: TITLES[0] }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Assistant: Revenue by company');
});

it('A suggestion that needs withheld rows says so and offers no retry', async () => {
  const compute = { name: 'compute_rows', input: { transforms: [] } };
  stubCustomModel([() => modelTools([compute, compute])]);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggestFromRequest(studio);
  const notice = studio.getByRole('region', { name: 'Chart suggestions' }).getByRole('status');
  await expect
    .element(notice)
    .toHaveTextContent(
      'This needs individual chart rows. They are off.Your chart is unchanged.DetailsRows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.',
    );
  await expect
    .element(notice.getByRole('button', { name: /try again|suggest again/i }))
    .not.toBeInTheDocument();
});
