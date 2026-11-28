import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { App } from '../App';
import { newProject } from '../core/project';
import { DRAFT_KEY } from '../drafts';
import { revenueSpec } from '../patterns';
import { renderStudio } from '../test/studio';
import { captureProjectDownload, renameDocument } from './document-menu.browser';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

function saveStatus(studio: Pick<Studio, 'getByRole'>) {
  return studio.getByRole('banner').getByRole('status');
}

function notice(studio: Studio) {
  return studio.getByRole('region', { name: 'Notification', exact: true });
}

function notifications(studio: Studio) {
  return studio.getByRole('status', { name: 'Notifications', exact: true });
}

function seedMalformedDraft() {
  const clear = Storage.prototype.clear;
  const storage = vi.spyOn(Storage.prototype, 'clear').mockImplementationOnce(function (
    this: Storage,
  ) {
    clear.call(this);
    this.setItem(DRAFT_KEY, '{ malformed draft');
  });
  onTestFinished(() => {
    storage.mockRestore();
  });
}

function failStorageWrites(prefix: string) {
  const setItem = Storage.prototype.setItem;
  const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key: string,
    value: string,
  ) {
    if (this === localStorage && key.startsWith(prefix))
      throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
    setItem.call(this, key, value);
  });
  onTestFinished(() => {
    storage.mockRestore();
  });
  return storage;
}

test('save status goes from Draft to Saving to Saved and stays Saved when reopened', async () => {
  const studio = await renderStudio();
  const status = saveStatus(studio);
  await expect.element(status).toMatchTextContent(/^Draft$/);
  const output = await status.findElement();
  const states = [output.textContent];
  const observer = new MutationObserver(() => {
    if (states.at(-1) !== output.textContent) states.push(output.textContent);
  });
  observer.observe(output, { childList: true, characterData: true, subtree: true });
  onTestFinished(() => observer.disconnect());

  await renameDocument(studio, 'Saved title');
  await expect.element(status).toMatchTextContent(/^Saved$/);
  expect(states).toEqual(['Draft', 'Saving', 'Saved']);

  // Mount a fresh app with the draft the edit wrote still in browser storage.
  await studio.unmount();
  const reopened = await render(<App />);
  await expect.element(saveStatus(reopened)).toMatchTextContent(/^Saved$/);
  await expect
    .element(reopened.getByRole('button', { name: 'Saved title, document menu', exact: true }))
    .toBeVisible();
});

test('opening a saved draft immediately shows Saved', async () => {
  const studio = await renderStudio({ project: newProject(revenueSpec) });
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
});

test('a failed save shows Not saved and offers a working project download', async () => {
  failStorageWrites(DRAFT_KEY);
  const studio = await renderStudio();
  const files = captureProjectDownload();
  await renameDocument(studio, 'Unsaved title');

  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  const failure = notice(studio);
  await expect
    .element(failure.getByText('Your changes are not saved in this browser', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      failure.getByText(
        'This browser could not save the draft. Download project to keep your source data and preparation.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await failure.getByRole('button', { name: 'Download project', exact: true }).click();
  expect(files.map(({ name }) => name)).toEqual(['openchart.studio.json']);
  expect(JSON.parse(await files[0].text).spec.chrome.title).toBe('Unsaved title');
});

test('the failed-save notice still offers Download project after a later save succeeds', async () => {
  const storage = failStorageWrites(DRAFT_KEY);
  const studio = await renderStudio();
  await renameDocument(studio, 'Unsaved title');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);

  storage.mockRestore();
  await renameDocument(studio, 'Saved title');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await expect
    .element(notice(studio).getByRole('button', { name: 'Download project' }))
    .toBeVisible();
});

test('if a malformed draft cannot be recovered, blocked autosave shows Not saved', async () => {
  seedMalformedDraft();
  failStorageWrites(`${DRAFT_KEY}.recovery.`);
  const studio = await renderStudio();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
});

test('the Notifications live region starts mounted and empty', async () => {
  const studio = await renderStudio();
  await expect.element(notice(studio)).not.toBeInTheDocument();
  await expect.element(notifications(studio)).toBeInTheDocument();
  await expect.element(notifications(studio)).toMatchTextContent(/^$/);
});

test('the malformed-draft notice persists across steps and dismissal empties the live region', async () => {
  seedMalformedDraft();
  const studio = await renderStudio();
  const liveRegion = notifications(studio);
  const message = /^The saved draft could not be opened\./;
  const announcement = await liveRegion.findElement();
  await expect.element(liveRegion).toMatchTextContent(message);

  const steps = studio.getByRole('navigation', { name: 'Steps' });
  for (const name of [/^Data$/, /^Visualize$/, /^Publish(, \d+ checks?)?$/]) {
    await steps.getByRole('link', { name }).click();
    await expect.element(steps.getByRole('link', { name })).toHaveAttribute('aria-current', 'step');
    await expect.element(notice(studio).getByText(message)).toBeVisible();
  }

  await notice(studio).getByRole('button', { name: 'Dismiss notification' }).click();
  await expect.element(notice(studio)).not.toBeInTheDocument();
  await expect.element(liveRegion).toMatchTextContent(/^$/);
  expect(liveRegion.element()).toBe(announcement);
});
