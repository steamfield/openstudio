/** Live text must survive blur and navigation before the next animation frame. */
import { expect, onTestFinished, test, vi } from 'vitest';
import { goToTab } from '../test/data-step';
import { documentTrigger } from '../test/document-menu';
import { expectUndo, readChartDocument } from '../test/refine-controls';
import { renderStudio } from '../test/studio';
import { whenVisible } from '../test/when-visible';

function holdAnimationFrames() {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

/** The document menu button once the chart's title is `title`. */
function documentMenu(studio: Awaited<ReturnType<typeof renderStudio>>, title: string) {
  return studio
    .getByRole('banner')
    .getByRole('button', { name: `${title}, document menu`, exact: true });
}

test('leaving Annotate before the next frame saves the last typed text', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const title = studio.getByRole('textbox', { name: 'Title', exact: true });
  await expect.element(title).toBeVisible();
  holdAnimationFrames();
  title.element().focus();
  await studio.userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}Last keystroke');
  const dataStep = whenVisible(studio.getByRole('button', { name: 'Import data', exact: true }));
  location.hash = location.hash.replace('/visualize/annotate', '/data');
  await dataStep;
  expect(title.query()).toBeNull();
  // The unmount flush commits after the Data step draws. Observe it without advancing the held
  // frame, which only a waiting command would run.
  await whenVisible(documentMenu(studio, 'Last keystroke'));
  expect(documentTrigger(studio).element()).toHaveAccessibleName('Last keystroke, document menu');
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
  title.element().focus();
  await studio.userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}Fresh title{Tab}');
  // Blur must commit before a waiting assertion can advance the held frame.
  await whenVisible(documentMenu(studio, 'Fresh title'));
  expect(title.element()).toHaveValue('Fresh title');
  expect(documentTrigger(studio).element()).toHaveAccessibleName('Fresh title, document menu');
  expect((await readChartDocument(studio)).chrome?.title).toBe('Fresh title');
});
