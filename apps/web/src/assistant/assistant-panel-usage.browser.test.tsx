/** Metering while replies run, across requests and when the conversation is cleared. */
import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { openProviderMenu } from '../test/assistant';
import { buildFindDataChart, findDataKeys, sendFindData } from '../test/find-data';
import { stubFindDataModel } from '../test/network/models';
import { textFrames } from '../test/organization-assistant';
import { held, panel, replay } from './assistant-panel.test-support';
import { openDataNetwork } from './find-data-panel.test-support';
import { forgetKey } from './keys/vault';

afterEach(() => forgetKey('custom'));

it('shows tokens between rounds and starts the meter over with a new conversation', async () => {
  const pending = held();
  const studio = await panel([
    replay(title.exchanges[0]),
    pending.response,
    () => sseResponse(textFrames('Ready.', 25, 2)),
  ]);
  await studio.request.fill('Set a title');
  await studio.userEvent.keyboard('{Enter}');
  const meter = studio.getByRole('status', { name: 'Usage this session' });
  await expect.element(meter).toHaveTextContent('Usage this session · 143 tokens');
  await expect.element(studio.log.getByText('Round 2', { exact: true })).toBeVisible();
  await studio.request.fill('Draft for later');
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'Set a titleSet the title to “Assistant title”StoppedChanges so far are one undo step.Undo',
    );
  await expect.element(studio.request).toHaveValue('Draft for later');
  await expect.element(studio.request).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(meter).toHaveTextContent('Usage this session · 170 tokens');
  const menu = await openProviderMenu(studio);
  await expect
    .element(menu)
    .toHaveTextContent(
      'Custom endpointCustom endpoint, this tab onlyUsage this session150 input · 20 outputCost unavailableChange providerForget key',
    );
  await studio.userEvent.keyboard('{Escape}');
  await studio.getByRole('button', { name: 'Assistant options' }).click();
  await studio.getByRole('menuitem', { name: 'New conversation' }).click();
  await expect.element(meter).not.toBeInTheDocument();
});

it('shows elapsed time for a silent request and lets Escape stop it outside IME composition', async () => {
  const pending = held();
  const studio = await panel([pending.response]);
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  await studio.request.fill('Explain');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.log.getByRole('status')).toHaveAccessibleName('Thinking');
  studio.request
    .element()
    .dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }),
    );
  await vi.advanceTimersByTimeAsync(65000);
  await expect.element(studio.log.getByText('1m 05s', { exact: true })).toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(studio.log)
    .toHaveTextContent('ExplainStoppedChanges so far are one undo step.');
});

it('shows reported public data usage in the panel header', async () => {
  await findDataKeys();
  stubFindDataModel([() => sseResponse(textFrames('Try another year.', 800, 4))]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  await expect.element(studio.getByText('Try another year.', { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('status', { name: 'Usage this session' }))
    .toHaveTextContent('Usage this session · 804 tokens');
});
