/** Browser coverage for the docked demo control and caption. */
import '../../../styles/global.css';
import { createRef } from 'react';
import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { DemoCaption } from './caption';
import { CONTROL_ATTRIBUTE, type DemoStatus } from './controller';
import { DemoPlaybar } from './DemoPlaybar';
import type { DemoPlayer } from './use-demo-pointer';

function player(status: DemoStatus = 'playing', caption: DemoCaption | null = null): DemoPlayer {
  return {
    status,
    caption,
    docked: true,
    playing: true,
    cursor: null,
    cursorRef: createRef(),
    ringRef: createRef(),
    play: vi.fn(),
    pause: vi.fn(),
    replay: vi.fn(),
  };
}

function bar() {
  const button = page.getByRole('button', { name: /demo$/ }).element();
  const root = button.parentElement;
  if (!root) throw new Error('Missing bar');
  return root;
}

const typed: DemoCaption = { kind: 'type', label: 'Title', text: 'Revenue' };

test('hides the control and caption when undocked or still', async () => {
  const p = player('playing', typed);
  const screen = await render(<DemoPlaybar player={p} />);
  await expect.element(page.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await screen.rerender(<DemoPlaybar player={{ ...p, docked: false }} />);
  await expect.element(page.getByRole('button', { name: 'Pause demo' })).not.toBeInTheDocument();
  expect(document.body.textContent).not.toContain('Revenue');
  await screen.rerender(<DemoPlaybar player={p} />);
  await expect.element(page.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await screen.rerender(<DemoPlaybar player={{ ...p, status: 'still' }} />);
  await expect.element(page.getByRole('button', { name: 'Pause demo' })).not.toBeInTheDocument();
  expect(document.body.textContent).not.toContain('Revenue');
});

test.each([
  ['waiting', 'Pause demo', 'pause'],
  ['playing', 'Pause demo', 'pause'],
  ['paused', 'Play demo', 'play'],
  ['done', 'Replay demo', 'replay'],
] as const)('%s offers %s', async (status, name, action) => {
  const p = player(status);
  await render(<DemoPlaybar player={p} />);
  await userEvent.click(page.getByRole('button', { name }));
  expect(p[action]).toHaveBeenCalledOnce();
});

test('keeps the end of a long typed caption and its caret inside the bar', async () => {
  const text = `${'A'.repeat(115)}END!!`;
  await render(
    <div style={{ width: 320 }}>
      <DemoPlaybar player={player('playing', { kind: 'type', label: 'Title', text })} />
    </div>,
  );
  await expect.element(page.getByText('Title', { exact: true })).toBeVisible();
  await expect.element(page.getByText(text, { exact: true })).toBeInTheDocument();
  const root = bar();
  const fieldText = page.getByText(text, { exact: true }).element();
  const caret = fieldText.nextElementSibling;
  if (!caret || !root.parentElement) throw new Error('Missing field');
  const range = document.createRange();
  range.setStart(fieldText.firstChild!, 115);
  range.setEnd(fieldText.firstChild!, 120);
  const end = range.getBoundingClientRect();
  expect(end.right).toBeLessThanOrEqual(caret.getBoundingClientRect().left + 1);
  expect(end.left).toBeGreaterThanOrEqual(
    fieldText.parentElement!.getBoundingClientRect().left - 1,
  );
  expect(caret.getBoundingClientRect().right).toBeLessThanOrEqual(
    root.getBoundingClientRect().right,
  );
  expect(root.getBoundingClientRect().width).toBeLessThanOrEqual(
    root.parentElement.getBoundingClientRect().width,
  );
});

test.each(['press', 'drag'] as const)('%s shows its caption as a chip', async (kind) => {
  await render(<DemoPlaybar player={player('playing', { kind, label: 'Grouped column' })} />);
  await expect.element(page.getByText('Grouped column', { exact: true })).toBeVisible();
  const chip = page.getByText('Grouped column', { exact: true }).element();
  expect(getComputedStyle(chip).textOverflow).toBe('ellipsis');
});

test('hides the caption from accessibility and marks the whole bar as a control', async () => {
  await render(<DemoPlaybar player={player('playing', typed)} />);
  await expect.element(page.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  const caption = page.getByText('Revenue', { exact: true }).element();
  expect(caption.closest('[aria-hidden="true"]')).not.toBeNull();
  expect(bar().hasAttribute(CONTROL_ATTRIBUTE)).toBe(true);
  expect(bar().contains(caption)).toBe(true);
});

test('keeps its height and touch target for empty and long captions', async () => {
  const p = player();
  const screen = await render(
    <div style={{ width: 320 }}>
      <DemoPlaybar player={p} />
    </div>,
  );
  const height = bar().getBoundingClientRect().height;
  expect(
    page.getByRole('button', { name: 'Pause demo' }).element().getBoundingClientRect().height,
  ).toBeGreaterThanOrEqual(44);
  for (const caption of [
    typed,
    { kind: 'press', label: 'Pressed' },
    { kind: 'type', label: '', text: '' },
    { kind: 'press', label: '' },
    { kind: 'type', label: 'L'.repeat(200), text: '' },
  ] satisfies DemoCaption[]) {
    await screen.rerender(
      <div style={{ width: 320 }}>
        <DemoPlaybar player={{ ...p, caption }} />
      </div>,
    );
    expect(bar().getBoundingClientRect().height).toBe(height);
    const region = bar().querySelector('[aria-hidden="true"]');
    const box = region?.lastElementChild;
    expect(box?.getBoundingClientRect().height).toBe(28);
    expect(bar().scrollWidth).toBeLessThanOrEqual(bar().clientWidth);
  }
});

test.each([false, true])('sticks within its chart block (grid: %s)', async (grid) => {
  await render(
    <div style={{ display: grid ? 'grid' : 'block' }}>
      <div>
        <div style={{ height: 1400 }}>Chart</div>
        <DemoPlaybar player={player()} />
      </div>
      {grid && <div style={{ height: 500 }}>Next section</div>}
    </div>,
  );
  const root = bar();
  const container = root.parentElement;
  if (!container) throw new Error('Missing chart block');
  window.scrollTo(0, 0);
  await expect
    .poll(() => Math.abs(root.getBoundingClientRect().bottom - innerHeight))
    .toBeLessThanOrEqual(1);
  window.scrollTo(0, container.getBoundingClientRect().bottom + scrollY - innerHeight + 100);
  await expect
    .poll(() =>
      Math.abs(root.getBoundingClientRect().bottom - container.getBoundingClientRect().bottom),
    )
    .toBeLessThanOrEqual(1);
  window.scrollTo(0, 0);
});
