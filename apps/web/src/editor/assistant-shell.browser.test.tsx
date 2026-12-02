/** Exercises the shell entry and key-gated shortcuts with the real editor and key storage. */

import { deleteDB, openDB } from 'idb';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { announceKeyChange, useKeyPresent } from '../assistant/key-present';
import { forgetKey, keepKey } from '../assistant/keys/vault';
import { KEYS_DATABASE } from '../assistant/keys/vault-names';
import { renderStudio } from '../test/studio';
import { Button } from '../ui';

beforeEach(async () => {
  await deleteDB(KEYS_DATABASE);
  announceKeyChange(false);
});
afterEach(async () => {
  await cleanup();
  await deleteDB(KEYS_DATABASE);
  announceKeyChange(false);
});

function ContextualEntry() {
  return useKeyPresent() ? <Button>Ask about this selection</Button> : <p>No connected key</p>;
}

test('Assistant toggles the panel and its Close button restores the inspector', async () => {
  // Below the width where both panels fit, the open assistant takes the inspector's room.
  const studio = await renderStudio({ viewport: { width: 1100, height: 900 } });
  const toggle = studio.getByRole('button', {
    name: 'Assistant',
    exact: true,
  });
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true, includeHidden: true });
  const inspector = studio.getByRole('complementary', { name: 'Inspector', includeHidden: true });
  const controlled = document.getElementById(toggle.element().getAttribute('aria-controls') ?? '');
  expect(controlled).not.toBeNull();
  expect(controlled).not.toBeVisible();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect.element(panel).not.toBeInTheDocument();
  await expect.element(inspector).toBeVisible();
  await toggle.click();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect.element(panel).toBeVisible();
  await expect.element(inspector).not.toBeVisible();
  await toggle.click();
  await expect.element(panel).not.toBeVisible();
  await expect.element(inspector).toBeVisible();
  await toggle.click();
  await panel.getByRole('button', { name: /Close/ }).click();
  await expect.element(toggle).toHaveFocus();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect.element(panel).not.toBeVisible();
  await expect.element(inspector).toBeVisible();
});

test('the open panel follows Data and Publish and closing restores the current step', async () => {
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true, includeHidden: true });
  await expect.element(panel).toBeVisible();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expect.element(studio.getByRole('region', { name: 'Data', exact: true })).toBeVisible();
  await expect.element(panel).toBeVisible();
  const data = studio.getByRole('region', { name: 'Data', exact: true });
  expect(data.element().getBoundingClientRect().left).toBeGreaterThanOrEqual(
    panel.element().getBoundingClientRect().right,
  );
  await studio.getByRole('link', { name: /^Publish/ }).click();
  const publish = studio.getByRole('complementary', { name: 'Publish', includeHidden: true });
  // At 1280 the desk keeps 640px between the two 320px panels, so both show.
  await expect.element(publish).toBeVisible();
  await expect.element(panel).toBeVisible();
  await panel.getByRole('button', { name: /Close/ }).click();
  await expect.element(publish).toBeVisible();
  await expect.element(studio.getByRole('main', { name: 'Canvas' })).toBeVisible();
});

test('contextual entries appear for a session key and disappear after forgetting it', async () => {
  const view = await render(<ContextualEntry />);
  const entry = view.getByRole('button', { name: 'Ask about this selection' });
  await expect.element(view.getByText('No connected key', { exact: true })).toBeVisible();
  await expect.element(entry).not.toBeInTheDocument();
  await keepKey('openrouter', 'sk-or-v1-test0000', { remember: false });
  announceKeyChange(true);
  await expect.element(entry).toBeVisible();
  await expect.element(view.getByText('No connected key', { exact: true })).not.toBeInTheDocument();
  await forgetKey('openrouter');
  announceKeyChange(false);
  await expect.element(entry).not.toBeInTheDocument();
  await expect.element(view.getByText('No connected key', { exact: true })).toBeVisible();
});

test('remembered records enable contextual entries without an announced session key', async () => {
  await keepKey('openrouter', 'sk-or-v1-test0000', { remember: true });
  const view = await render(<ContextualEntry />);
  const entry = view.getByRole('button', { name: 'Ask about this selection' });
  await expect.element(entry).toBeVisible();
  announceKeyChange(false);
  await expect.element(entry).toBeVisible();
  await forgetKey('openrouter');
  announceKeyChange(false);
  await expect.element(entry).not.toBeInTheDocument();
  await expect.element(view.getByText('No connected key', { exact: true })).toBeVisible();
});

test('an encryption key without provider records does not enable contextual entries', async () => {
  await keepKey('openrouter', 'sk-or-v1-test0000', { remember: true });
  const view = await render(<ContextualEntry />);
  const entry = view.getByRole('button', { name: 'Ask about this selection' });
  await expect.element(entry).toBeVisible();
  await forgetKey('openrouter');
  announceKeyChange(false);
  await expect.element(view.getByText('No connected key', { exact: true })).toBeVisible();
  await expect.element(entry).not.toBeInTheDocument();
});

test('a fresh subscription starts absent while its remembered-key read is pending', async () => {
  await keepKey('openrouter', 'sk-or-v1-test0000', { remember: true });
  const connected = await render(<ContextualEntry />);
  await expect
    .element(connected.getByRole('button', { name: 'Ask about this selection' }))
    .toBeVisible();
  await cleanup();
  const database = await openDB(KEYS_DATABASE);
  const blocked = Promise.withResolvers<void>();
  const removing = deleteDB(KEYS_DATABASE, { blocked: () => blocked.resolve() });
  await blocked.promise;
  try {
    const reopened = await render(<ContextualEntry />);
    await expect.element(reopened.getByText('No connected key', { exact: true })).toBeVisible();
    await expect
      .element(reopened.getByRole('button', { name: 'Ask about this selection' }))
      .not.toBeInTheDocument();
  } finally {
    database.close();
    await removing;
  }
});

test('opens the editor and assistant when access to sessionStorage is denied', async () => {
  const denied = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
    throw new DOMException('Storage denied', 'SecurityError');
  });
  try {
    const studio = await renderStudio();
    await expect.element(studio.getByRole('main', { name: 'Canvas', exact: true })).toBeVisible();
    await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
    await expect
      .element(
        studio.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }),
      )
      .toBeVisible();
    await expect
      .element(studio.getByRole('region', { name: 'Assistant', exact: true }).getByRole('alert'))
      .not.toBeInTheDocument();
  } finally {
    denied.mockRestore();
  }
});
