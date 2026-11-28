import { expect, onTestFinished, test } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { App } from '../App';
import { newProject } from '../core/project';
import { revenueSpec } from '../patterns';
import { failChartWrites, restoreChartWrites, seedDamagedChart } from '../test/storage';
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

test('save status goes from Saved to Saving to Saved and stays Saved when reopened', async () => {
  const studio = await renderStudio();
  const status = saveStatus(studio);
  await expect.element(status).toMatchTextContent(/^Saved$/);
  const output = await status.findElement();
  const states = [output.textContent];
  const observer = new MutationObserver(() => {
    if (states.at(-1) !== output.textContent) states.push(output.textContent);
  });
  observer.observe(output, { childList: true, characterData: true, subtree: true });
  onTestFinished(() => observer.disconnect());

  await renameDocument(studio, 'Saved title');
  await expect.element(status).toMatchTextContent(/^Saved$/);
  expect(states).toEqual(['Saved', 'Saving', 'Saved']);

  // Mount a fresh app with the chart the edit wrote still in browser storage.
  await studio.unmount();
  const reopened = await render(<App />);
  await expect.element(saveStatus(reopened)).toMatchTextContent(/^Saved$/);
  await expect
    .element(reopened.getByRole('button', { name: 'Saved title, document menu', exact: true }))
    .toBeVisible();
});

test('opening a stored chart shows Saved', async () => {
  const studio = await renderStudio({ project: newProject(revenueSpec) });
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
});

test('a failed save shows Not saved and offers a working project download', async () => {
  const studio = await renderStudio();
  failChartWrites();
  const files = captureProjectDownload();
  await renameDocument(studio, 'Unsaved title');

  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  const failure = notice(studio);
  await expect
    .element(failure.getByText('This browser is out of space', { exact: true }))
    .toBeVisible();
  await failure.getByRole('button', { name: 'Download project', exact: true }).click();
  expect(files.map(({ name }) => name)).toEqual(['openchart.studio.json']);
  expect(JSON.parse(await files[0].text).spec.chrome.title).toBe('Unsaved title');
});

test('the failed-save notice still offers Download project after a later save succeeds', async () => {
  const studio = await renderStudio();
  failChartWrites();
  await renameDocument(studio, 'Unsaved title');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);

  restoreChartWrites();
  await renameDocument(studio, 'Saved title');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await expect
    .element(notice(studio).getByRole('button', { name: 'Download project' }))
    .toBeVisible();
});

test('a damaged chart opens its library row, not the editor', async () => {
  const studio = await renderStudio();
  await seedDamagedChart('  { damaged original\n');
  location.hash = '#/chart/damaged-chart/data';
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  await expect.element(studio.getByText('Damaged chart', { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('navigation', { name: 'Steps' })).not.toBeInTheDocument();
});
test('the Notifications live region starts mounted and empty', async () => {
  const studio = await renderStudio();
  await expect.element(notice(studio)).not.toBeInTheDocument();
  await expect.element(notifications(studio)).toBeInTheDocument();
  await expect.element(notifications(studio)).toMatchTextContent(/^$/);
});

test('an export notice persists across steps and dismissal empties the live region', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  captureProjectDownload();
  const liveRegion = notifications(studio);
  const message = /^Your SVG export is ready\.$/;
  const announcement = await liveRegion.findElement();
  await studio
    .getByRole('group', { name: 'Export', exact: true })
    .getByRole('button', { name: 'Export', exact: true })
    .click();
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
