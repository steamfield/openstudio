/** Nested disclosure caret states. */
import '../styles/app.css';
import { expect, onTestFinished, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { Section } from './Section';

function caretRotation(head: Element): string {
  // The caret is decorative, so its visual state has no separate accessible element.
  const caret = head.firstElementChild;
  if (!(caret instanceof HTMLSpanElement)) throw new Error('Expected the disclosure caret.');
  return getComputedStyle(caret).rotate;
}

test('a nested disclosure caret follows its own open state', async () => {
  onTestFinished(cleanup);
  const view = await render(
    <Section title="Outer">
      <Section title="Inner" defaultExpanded={false}>
        Inner content
      </Section>
    </Section>,
  );
  const outer = await view.getByRole('button', { name: 'Outer', exact: true }).findElement();
  const inner = view.getByRole('button', { name: 'Inner', exact: true });
  const head = await inner.findElement();
  await expect.poll(() => caretRotation(head)).toBe('none');
  await expect.poll(() => caretRotation(outer)).toBe('90deg');
  await inner.click();
  await expect.poll(() => caretRotation(head)).toBe('90deg');
});
