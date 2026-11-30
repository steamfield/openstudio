/** Live text must survive blur and navigation before the next animation frame. */
import { expect, onTestFinished, test, vi } from 'vitest';
import { goToTab } from '../test/data-step';
import { expectUndo, readChartDocument } from '../test/refine-controls';
import { renderStudio } from '../test/studio';

function holdAnimationFrames() {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

test('leaving Annotate before the next frame saves the last typed text', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const title = studio.getByRole('textbox', { name: 'Title', exact: true });
  await expect.element(title).toBeVisible();
  holdAnimationFrames();
  await title.fill('Last keystroke');
  location.hash = location.hash.replace('/visualize/annotate', '/data');
  await expect.element(title).not.toBeInTheDocument();
  vi.useRealTimers();
  await goToTab(studio, 'Annotate');
  await expect.element(title).toHaveValue('Last keystroke');
  expect((await readChartDocument(studio)).chrome?.title).toBe('Last keystroke');
  await expectUndo(studio, 'Set the title to “Last keystroke”');
  await title.fill('Separate edit');
  await studio.userEvent.tab();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(title).toHaveValue('Last keystroke');
});

test('blurring before the next frame keeps the committed title visible', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const title = studio.getByRole('textbox', { name: 'Title', exact: true });
  await expect.element(title).toBeVisible();
  holdAnimationFrames();
  await title.fill('Fresh title');
  await studio.userEvent.tab();
  await expect.element(title).toHaveValue('Fresh title');
  vi.useRealTimers();
  expect((await readChartDocument(studio)).chrome?.title).toBe('Fresh title');
});
