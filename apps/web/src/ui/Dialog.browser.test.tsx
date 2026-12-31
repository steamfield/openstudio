import { holdOverlayExit } from '../test/overlay-motion';
/** Checks dialog layout with a body taller than the browser viewport. */
import '../styles/app.css';
import { expect, onTestFinished, test } from 'vitest';
import { page } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { Button, Dialog } from './index';

test('a tall dialog keeps its heading and foot action in view while its body scrolls', async () => {
  onTestFinished(cleanup);
  await page.viewport(1280, 900);
  const view = await render(
    <Dialog
      title="Long request"
      isOpen
      onOpenChange={() => undefined}
      actions={<Button>Finish reading</Button>}
    >
      <section aria-label="Request details">
        {Array.from({ length: 100 }, (_, i) => (
          <p key={i}>Request line {i + 1}</p>
        ))}
      </section>
    </Dialog>,
  );
  const heading = view.getByRole('heading', { name: 'Long request', exact: true });
  const foot = view.getByRole('button', { name: 'Finish reading', exact: true });
  const inView = () =>
    [heading.element(), foot.element()].map((element) => {
      const rect = element.getBoundingClientRect();
      return rect.top >= 0 && rect.bottom <= window.innerHeight;
    });
  await expect.poll(inView).toEqual([true, true]);
  await view.getByText('Request line 100', { exact: true }).click();
  await expect.poll(inView).toEqual([true, true]);
});

test('a closing dialog keeps its last open content and width through the fade', async () => {
  onTestFinished(cleanup);
  const frame = (open: boolean) => (
    <Dialog title="Import" isOpen={open} wide={open} onOpenChange={() => undefined}>
      {open ? 'Review the new rows' : 'Choose a file'}
    </Dialog>
  );
  const view = await render(frame(true));
  const dialog = await page.getByRole('dialog', { name: 'Import' }).findElement();
  const width = dialog.getBoundingClientRect().width;
  const paused = holdOverlayExit();
  await view.rerender(frame(false));
  await paused();
  expect(dialog.textContent).toContain('Review the new rows');
  expect(dialog.getBoundingClientRect().width).toBe(width);
});
