/** Nested disclosure caret states. */
import '../styles/app.css';
import { expect, onTestFinished, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { Section, SectionMarkContext } from './Section';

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

test('a marked section reveals a new part but respects collapse for the same part', async () => {
  onTestFinished(cleanup);
  const onClear = vi.fn();
  const section = (revealKey: string) => (
    <SectionMarkContext.Provider value={{ clearLabel: 'Clear the selection', onClear, revealKey }}>
      <Section title="Colors" meta="Theme" defaultExpanded={false}>
        <Section title="Nested" defaultExpanded={false}>
          Nested body
        </Section>
      </Section>
    </SectionMarkContext.Provider>
  );
  const view = await render(section('Amazon'));
  const head = view.getByRole('button', { name: 'Colors', exact: true });
  await expect.element(head).toHaveAttribute('aria-expanded', 'true');
  const heading = await view
    .getByRole('heading', { name: 'Colors Clear the selection', exact: true })
    .findElement();
  expect(getComputedStyle(heading).boxShadow).toContain('inset');
  expect(getComputedStyle(heading).boxShadow).toContain('0px -1px 0px');
  await expect.element(view.getByText('Theme', { exact: true })).not.toBeInTheDocument();
  await expect
    .element(view.getByRole('button', { name: 'Clear the selection', exact: true }))
    .toHaveLength(1);
  await head.click();
  await view.rerender(section('Amazon'));
  await expect.element(head).toHaveAttribute('aria-expanded', 'false');
  await view.rerender(section('Apple'));
  await expect.element(head).toHaveAttribute('aria-expanded', 'true');
  await expect
    .element(view.getByRole('button', { name: 'Nested', exact: true }))
    .toHaveAttribute('aria-expanded', 'false');
  await view.getByRole('button', { name: 'Clear the selection', exact: true }).click();
  expect(onClear).toHaveBeenCalledOnce();
});

test('an unmarked section has no clear button', async () => {
  onTestFinished(cleanup);
  const view = await render(
    <Section title="Plain" meta="Automatic">
      Content
    </Section>,
  );
  await expect
    .element(view.getByRole('button', { name: 'Plain Automatic', exact: true }))
    .toBeVisible();
  await expect
    .element(view.getByRole('button', { name: 'Clear the selection', exact: true }))
    .not.toBeInTheDocument();
});
