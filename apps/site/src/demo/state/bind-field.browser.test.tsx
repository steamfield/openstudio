import { useRef } from 'react';
import { expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { bindField, DemoControl, type, useDemo, useDemoProject } from '..';
import { context, fieldCall, fieldValue, start } from '../test/fixture/state';
import { holdClock, playUntil } from '../test/landing-demo';
import { FAST_TIMING } from '../test/timing';

const SCRIPT = [
  type({ role: 'textbox', name: 'Mapped' }, 'Typed'),
  type({ role: 'textbox', name: 'Unmapped' }, 'Ignored'),
];
function Island() {
  const root = useRef<HTMLDivElement>(null);
  const project = useDemoProject({
    start,
    end: start,
    context,
    fieldCall: (current, _key, text) => fieldCall(current, 'title', text),
    fieldValue: (current) => fieldValue(current, 'title'),
  });
  const player = useDemo(
    root,
    SCRIPT,
    {
      reset: project.reset,
      showEnd: project.showEnd,
      type: bindField(project, (el) =>
        el.getAttribute('aria-label') === 'Mapped' ? 'title' : null,
      ),
    },
    { autoplay: false, timing: { ...FAST_TIMING, perCharacterMs: 200 } },
  );
  return (
    <div ref={root}>
      <input aria-label="Mapped" value={fieldValue(project.project, 'title')} readOnly />
      <input aria-label="Unmapped" value="Untouched" readOnly />
      <output aria-label="Draft">{JSON.stringify(project.draftValue)}</output>
      <output aria-label="Preview">{fieldValue(project.project, 'title')}</output>
      <output aria-label="Undo label">{project.undoLabel ?? 'Nothing to undo'}</output>
      <DemoControl player={player} />
    </div>
  );
}
it('types each mapped character into the preview and commits once while leaving an unmapped field alone', async () => {
  holdClock();
  await render(<Island />);
  await expect.element(page.getByRole('button', { name: 'Play demo' })).toBeVisible();
  const play = page.getByRole('button', { name: 'Play demo' }).element();
  if (!(play instanceof HTMLElement)) throw new TypeError('Expected an HTML button');
  play.focus();
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => page.getByLabelText('Preview').element().textContent).toBe('T');
  await expect
    .poll(() => page.getByLabelText('Undo label').element().textContent)
    .toBe('Nothing to undo');
  await playUntil(page.getByRole('button', { name: 'Replay demo' }));
  expect(page.getByLabelText('Draft').element().textContent).toBe('null');
  expect(page.getByRole('textbox', { name: 'Mapped', exact: true }).element()).toHaveValue('Typed');
  expect(page.getByRole('textbox', { name: 'Unmapped', exact: true }).element()).toHaveValue(
    'Untouched',
  );
  await expect.poll(() => page.getByLabelText('Preview').element().textContent).toBe('Typed');
  await expect
    .poll(() => page.getByLabelText('Undo label').element().textContent)
    .toBe('Set the title to “Typed”');
});
