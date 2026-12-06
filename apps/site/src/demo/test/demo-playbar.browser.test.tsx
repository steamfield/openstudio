/** Browser coverage for the docked demo control and caption. */
import '../../styles/global.css';
import { isInaccessible } from '@testing-library/dom';
import { createRef } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { DemoCaption } from '../player/caption';
import { CONTROL_ATTRIBUTE, type DemoStatus } from '../player/controller';
import { DemoPlaybar } from '../react/DemoPlaybar';
import type { DemoPlayer } from '../react/use-demo';
import { recordBarCaptions } from './landing-demo';

function player(status: DemoStatus = 'playing', caption: DemoCaption | null = null): DemoPlayer {
  return {
    chapters: [],
    chapterIndex: 0,
    seek: async () => {},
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

/** The bar's accessible group, which contains its control and visual caption. */
function bar() {
  return page.getByRole('group', { name: 'Demo controls' });
}

function visibleCaretAfter(text: Element): DOMRect {
  const rect = text.getBoundingClientRect();
  const caret = document.elementFromPoint(rect.right + 0.5, (rect.top + rect.bottom) / 2);
  if (!caret || getComputedStyle(caret).backgroundColor === 'rgba(0, 0, 0, 0)') {
    throw new Error('Caret is not visible after text');
  }
  return caret.getBoundingClientRect();
}

const typed: DemoCaption = { kind: 'type', label: 'Title', text: 'Revenue' };

test('hides the control and caption when undocked or still', async () => {
  const p = player('playing', typed);
  const screen = await render(<DemoPlaybar player={p} />);
  await expect.element(page.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await expect.element(page.getByText('Revenue', { exact: true })).toBeVisible();
  await screen.rerender(<DemoPlaybar player={{ ...p, docked: false }} />);
  await expect.element(page.getByRole('button', { name: 'Pause demo' })).not.toBeInTheDocument();
  await expect.element(page.getByRole('group', { name: 'Demo controls' })).not.toBeInTheDocument();
  await expect.element(page.getByText('Revenue', { exact: true })).not.toBeInTheDocument();
  await screen.rerender(<DemoPlaybar player={p} />);
  await expect.element(page.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await expect.element(page.getByText('Revenue', { exact: true })).toBeVisible();
  await screen.rerender(<DemoPlaybar player={{ ...p, status: 'still' }} />);
  await expect.element(page.getByRole('button', { name: 'Pause demo' })).not.toBeInTheDocument();
  await expect.element(page.getByRole('group', { name: 'Demo controls' })).not.toBeInTheDocument();
  await expect
    .element(page.getByRole('button', { name: 'Play', exact: true, includeHidden: true }))
    .not.toBeVisible();
});

test('fills the stacked server bar with one inert control before the accessible player replaces it', async () => {
  await page.viewport(375, 812);
  onTestFinished(() => page.viewport(1280, 900));
  const p = player('playing');
  const screen = await render(
    <div className="demo-stage">
      <DemoPlaybar player={p} />
    </div>,
  );
  const live = bar();
  await expect.element(live).toBeVisible();
  const height = live.element().getBoundingClientRect().height;
  await screen.rerender(
    <div className="demo-stage">
      <DemoPlaybar player={{ ...p, status: 'still', docked: false }} />
    </div>,
  );
  const shell = page.getByRole('button', { name: 'Play', exact: true, includeHidden: true });
  await expect.element(shell).toBeVisible();
  await expect.element(shell).toBeDisabled();
  expect({
    height: shell.element().parentElement?.getBoundingClientRect().height,
    hidden: shell.element().parentElement?.getAttribute('aria-hidden'),
    inert: shell.element().parentElement?.hasAttribute('inert'),
    tabIndex: shell.element().getAttribute('tabindex'),
  }).toEqual({ height, hidden: 'true', inert: true, tabIndex: '-1' });
  await expect.element(live).not.toBeInTheDocument();
  await screen.rerender(
    <div className="demo-stage">
      <DemoPlaybar player={p} />
    </div>,
  );
  await expect.element(live).toBeVisible();
  await expect.element(shell).not.toBeInTheDocument();
  await page.viewport(1280, 900);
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

test('starts short text at the field edge with the caret after it', async () => {
  const screen = await render(<DemoPlaybar player={player('playing', typed)} />);
  screen.container.style.width = '320px';
  const label = page.getByText('Title', { exact: true }).element().getBoundingClientRect();
  const text = page.getByText('Revenue', { exact: true }).element();
  const rect = text.getBoundingClientRect();
  // The gap, field border and field padding locate its content start.
  expect(Math.abs(rect.left - (label.right + 8 + 1 + 8))).toBeLessThanOrEqual(1);
  const caret = visibleCaretAfter(text);
  expect(Math.abs(caret.left - rect.right)).toBeLessThanOrEqual(1);
});

test('keeps the end of a long typed caption and its caret inside the bar', async () => {
  const text = `${'A'.repeat(115)}END!!`;
  const screen = await render(
    <DemoPlaybar player={player('playing', { kind: 'type', label: 'Title', text })} />,
  );
  screen.container.style.width = '320px';
  await expect.element(page.getByText('Title', { exact: true })).toBeVisible();
  const fieldText = page.getByText(text, { exact: true }).element();
  const range = document.createRange();
  range.setStart(fieldText.firstChild!, 115);
  range.setEnd(fieldText.firstChild!, 120);
  const end = range.getBoundingClientRect();
  const root = bar().element().getBoundingClientRect();
  expect(document.elementFromPoint(end.left + 1, (end.top + end.bottom) / 2)).toBe(fieldText);
  const caret = visibleCaretAfter(fieldText);
  expect(caret.right).toBeLessThanOrEqual(root.right);
  expect(caret.right).toBeLessThanOrEqual(innerWidth);
  expect(root.width).toBeLessThanOrEqual(320);
});

test('truncates a long label while keeping typed text and caret visible', async () => {
  const label = 'L'.repeat(200);
  const screen = await render(
    <DemoPlaybar player={player('playing', { kind: 'type', label, text: 'Revenue' })} />,
  );
  screen.container.style.width = '360px';
  const labelElement = page.getByText(label, { exact: true }).element();
  const text = page.getByText('Revenue', { exact: true }).element();
  const rect = text.getBoundingClientRect();
  expect(labelElement.scrollWidth).toBeGreaterThan(labelElement.clientWidth);
  expect(getComputedStyle(labelElement).textOverflow).toBe('ellipsis');
  expect(document.elementFromPoint(rect.left + 1, (rect.top + rect.bottom) / 2)).toBe(text);
  expect(document.elementFromPoint(rect.right - 1, (rect.top + rect.bottom) / 2)).toBe(text);
  expect(visibleCaretAfter(text).right).toBeLessThanOrEqual(
    bar().element().getBoundingClientRect().right,
  );
});

test.each(['press', 'drag'] as const)('%s shows its caption as a chip', async (kind) => {
  await render(<DemoPlaybar player={player('playing', { kind, label: 'Grouped column' })} />);
  const recorded = recordBarCaptions(bar());
  try {
    await expect.poll(recorded.captions).toEqual(['Grouped column']);
  } finally {
    recorded.stop();
  }
  await expect.element(page.getByText('Grouped column', { exact: true })).toBeVisible();
  const chip = page.getByText('Grouped column', { exact: true }).element();
  expect(getComputedStyle(chip).textOverflow).toBe('ellipsis');
  const textRect = chip.getBoundingClientRect();
  const background = document.elementFromPoint(
    textRect.left - 6,
    (textRect.top + textRect.bottom) / 2,
  );
  if (!background) throw new Error('Missing chip background');
  const backgroundRect = background.getBoundingClientRect();
  expect(
    Math.abs((textRect.top + textRect.bottom - backgroundRect.top - backgroundRect.bottom) / 2),
  ).toBeLessThanOrEqual(0.25);
});

test('hides the caption from accessibility and marks the whole bar as a control', async () => {
  await render(<DemoPlaybar player={player('playing', typed)} />);
  await expect.element(bar()).toBeVisible();
  const button = page.getByRole('button', { name: 'Pause demo' });
  await expect.element(button).toBeVisible();
  const caption = page.getByText('Revenue', { exact: true }).element();
  const root = bar().element();
  expect(isInaccessible(caption)).toBe(true);
  expect(button.element().closest(`[${CONTROL_ATTRIBUTE}]`)).not.toBeNull();
  expect(caption.closest(`[${CONTROL_ATTRIBUTE}]`)).toBe(root);
  expect(root.contains(button.element())).toBe(true);
});

test('keeps its height and touch target for empty and long captions', async () => {
  const p = player();
  const screen = await render(<DemoPlaybar player={p} />);
  screen.container.style.width = '320px';
  const height = bar().element().getBoundingClientRect().height;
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
    await screen.rerender(<DemoPlaybar player={{ ...p, caption }} />);
    const root = bar().element();
    expect(root.getBoundingClientRect().height).toBe(height);
    expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  }
});

test.each([false, true])('sticks within its chart block (grid: %s)', async (grid) => {
  await render(
    <div style={{ display: grid ? 'grid' : 'block' }}>
      <div>
        <div style={{ height: 1400 }}>Chart</div>
        <DemoPlaybar player={player('playing', typed)} />
      </div>
      {grid && <div style={{ height: 500 }}>Next section</div>}
    </div>,
  );
  const root = bar().element();
  const chart = page.getByText('Chart', { exact: true }).element();
  window.scrollTo(0, 0);
  await expect
    .poll(() => Math.abs(root.getBoundingClientRect().bottom - innerHeight))
    .toBeLessThanOrEqual(1);
  window.scrollTo(
    0,
    chart.getBoundingClientRect().bottom +
      root.getBoundingClientRect().height +
      scrollY -
      innerHeight +
      100,
  );
  await expect
    .poll(() => Math.abs(root.getBoundingClientRect().top - chart.getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(1);
  window.scrollTo(0, 0);
});

test('records every typed caption, a press and the cleared caption without consecutive duplicates', async () => {
  const p = player('playing', { kind: 'type', label: 'Title', text: '' });
  const screen = await render(<DemoPlaybar player={p} />);
  const recorded = recordBarCaptions(bar());
  try {
    for (const [text, expected] of [
      ['R', ['Title: ', 'Title: R']],
      ['Re', ['Title: ', 'Title: R', 'Title: Re']],
    ] as const) {
      await screen.rerender(
        <DemoPlaybar player={{ ...p, caption: { kind: 'type', label: 'Title', text } }} />,
      );
      await expect.poll(recorded.captions).toEqual(expected);
    }
    await screen.rerender(
      <DemoPlaybar player={{ ...p, caption: { kind: 'press', label: 'Title: Re' } }} />,
    );
    await screen.rerender(
      <DemoPlaybar player={{ ...p, caption: { kind: 'press', label: 'Grouped column' } }} />,
    );
    await expect
      .poll(recorded.captions)
      .toEqual(['Title: ', 'Title: R', 'Title: Re', 'Grouped column']);
    await screen.rerender(<DemoPlaybar player={{ ...p, caption: null }} />);
    await expect
      .poll(recorded.captions)
      .toEqual(['Title: ', 'Title: R', 'Title: Re', 'Grouped column', '']);
  } finally {
    recorded.stop();
  }
  await screen.rerender(<DemoPlaybar player={p} />);
  await expect.element(bar().getByText('Title', { exact: true })).toBeVisible();
  expect(recorded.captions()).toEqual(['Title: ', 'Title: R', 'Title: Re', 'Grouped column', '']);
});

test('refuses to record a group without a hidden caption region', async () => {
  await render(<fieldset aria-label="Demo controls">No caption</fieldset>);
  await expect.element(bar()).toBeVisible();
  expect(() => recordBarCaptions(bar())).toThrowError(
    new Error('Demo controls has no hidden caption region.'),
  );
});
