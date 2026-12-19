/** Browser coverage for the docked demo control and caption. */
import '../../styles/global.css';
import { isInaccessible } from '@testing-library/dom';
import { useRef, useState } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  COARSE_POINTER_QUERY,
  click,
  DemoPlaybar,
  type DemoStep,
  drag,
  type,
  useDemo,
  wait,
} from '..';
import { CONTROL_ATTRIBUTE } from '../player/controller';
import { browserMatches, holdClock, playUntil, recordBarCaptions } from './landing-demo';

const LONG = `${'A'.repeat(115)}END!!`;
const SCRIPT: DemoStep[] = [
  click({ role: 'button', name: 'Grouped column' }),
  type({ role: 'textbox', name: 'Title' }, 'Revenue'),
  wait(1000),
];

/** A small island using the same player and dock as a landing section. */
function Fixture({
  docked = true,
  script = SCRIPT,
  grid = false,
  tall = false,
  initial = '',
}: {
  docked?: boolean | null;
  script?: readonly DemoStep[];
  grid?: boolean;
  tall?: boolean;
  initial?: string;
}) {
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState(initial);
  const [chosen, setChosen] = useState(false);
  const player = useDemo(
    root,
    script,
    {
      reset: () => {
        setTitle(initial);
        setChosen(false);
      },
      showEnd: () => {
        setTitle('Revenue');
        setChosen(true);
      },
      type: ({ text }) => setTitle(text),
      drag: () => {},
    },
    {
      dock: { docked, stageRef: stage },
      label: 'Fixture',
      timing: { moveMs: 30, pressMs: 10, perCharacterMs: 50 },
    },
  );
  return (
    <section ref={root} aria-label="Fixture">
      <button type="button" onClick={() => setChosen(true)}>
        Grouped column
      </button>
      <p>{chosen ? 'Chosen' : 'Not chosen'}</p>
      <label>
        Title
        <input value={title} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <div style={{ display: grid ? 'grid' : 'block' }}>
        <div className="demo-stage">
          <div ref={stage} style={{ height: tall ? 1400 : 100 }}>
            Chart
          </div>
          <DemoPlaybar player={player} />
        </div>
        {grid && <div style={{ height: 500 }}>Next section</div>}
      </div>
    </section>
  );
}

/** The bar's accessible group. */
function bar() {
  return page.getByRole('group', { name: 'Demo controls' });
}

/** Hold the player's clock with the browser and player using the same pointer. */
async function setup(coarse = true) {
  const input = cdp();
  await input.send('Emulation.setTouchEmulationEnabled', { enabled: coarse, maxTouchPoints: 2 });
  onTestFinished(async () => {
    await input.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  });
  browserMatches(COARSE_POINTER_QUERY, coarse);
  holdClock();
}

/** Advance one character at a time until the caption reaches the requested text. */
async function reach(text: string) {
  await expect
    .poll(
      async () => {
        await vi.advanceTimersByTimeAsync(10);
        await new Promise(requestAnimationFrame);
        return bar().getByText(text, { exact: true }).query() !== null;
      },
      { interval: 0 },
    )
    .toBe(true);
}

/** Finds the visible caret immediately following the field text. */
function caretAfter(text: Element): DOMRect {
  const rect = text.getBoundingClientRect();
  const caret = document.elementFromPoint(rect.right + 0.5, (rect.top + rect.bottom) / 2);
  if (!caret || getComputedStyle(caret).backgroundColor === 'rgba(0, 0, 0, 0)')
    throw new Error('Caret is not visible');
  return caret.getBoundingClientRect();
}

test('hides the bar when undocked', async () => {
  await setup();
  const screen = await render(<Fixture />);
  await expect.element(bar()).toBeVisible();
  await screen.rerender(<Fixture docked={false} />);
  await expect.element(bar()).not.toBeInTheDocument();
});

test('keeps the shell out of reach and the same height as the live bar', async () => {
  await setup();
  await page.viewport(375, 812);
  onTestFinished(() => page.viewport(1280, 900));
  const screen = await render(
    <>
      <button type="button">Before island</button>
      <Fixture docked={null} />
      <button type="button">After island</button>
    </>,
  );
  const shell = page.getByRole('button', { name: 'Play', exact: true, includeHidden: true });
  await expect.element(shell).toBeVisible();
  await expect.element(shell).toBeDisabled();
  expect(isInaccessible(shell.element())).toBe(true);
  await expect
    .element(page.getByRole('button', { name: 'Play', exact: true }))
    .not.toBeInTheDocument();
  const shellContainer = shell.element().parentElement;
  if (!shellContainer) throw new Error('Shell has no container');
  const height = shellContainer.getBoundingClientRect().height;
  page.getByRole('button', { name: 'Before island' }).element().focus();
  await userEvent.keyboard('{Tab}');
  await expect.element(page.getByRole('button', { name: 'Grouped column' })).toHaveFocus();
  await userEvent.keyboard('{Tab}');
  await expect.element(page.getByRole('textbox', { name: 'Title' })).toHaveFocus();
  await userEvent.keyboard('{Tab}');
  await expect.element(page.getByRole('button', { name: 'After island' })).toHaveFocus();
  await screen.rerender(
    <>
      <button type="button">Before island</button>
      <Fixture />
      <button type="button">After island</button>
    </>,
  );
  await expect.element(bar()).toBeVisible();
  expect(bar().element().getBoundingClientRect().height).toBe(height);
  await expect.element(shell).not.toBeInTheDocument();
});

test('offers Pause while waiting for the chart to enter view', async () => {
  await setup();
  await render(
    <div style={{ marginTop: 1600 }}>
      <Fixture />
    </div>,
  );
  const pause = bar().getByRole('button', { name: 'Pause demo' });
  await expect.element(pause).toHaveTextContent('Pause');
  pause.element().focus({ preventScroll: true });
  await userEvent.keyboard('{Enter}');
  await expect.element(bar().getByRole('button', { name: 'Play demo' })).toHaveTextContent('Play');
  await vi.advanceTimersByTimeAsync(1000);
  await expect.element(page.getByRole('textbox', { name: 'Title' })).toHaveValue('');
});

test('pauses and resumes the real script and offers replay after it finishes', async () => {
  await setup();
  await render(<Fixture />);
  const pause = bar().getByRole('button', { name: 'Pause demo' });
  await expect.element(pause).toHaveTextContent('Pause');
  await reach('R');
  pause.element().focus();
  await userEvent.keyboard('{Enter}');
  await expect.element(bar().getByRole('button', { name: 'Play demo' })).toHaveTextContent('Play');
  await vi.advanceTimersByTimeAsync(1000);
  await expect.element(page.getByRole('textbox', { name: 'Title' })).toHaveValue('R');
  bar().getByRole('button', { name: 'Play demo' }).element().focus();
  await userEvent.keyboard('{Enter}');
  await playUntil(bar().getByRole('button', { name: 'Replay demo' }));
  await expect.element(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Revenue');
  await expect
    .element(bar().getByRole('button', { name: 'Replay demo' }))
    .toHaveTextContent('Replay');
  bar().getByRole('button', { name: 'Replay demo' }).element().focus();
  await userEvent.keyboard('{Enter}');
  await expect.element(bar().getByRole('button', { name: 'Pause demo' })).toBeVisible();
});

test('shows the script captions and hides them from accessibility', async () => {
  await setup();
  await render(<Fixture />);
  await expect.element(bar()).toBeVisible();
  const recorded = recordBarCaptions(bar());
  onTestFinished(recorded.stop);
  await reach('Grouped column');
  const chip = bar().getByText('Grouped column', { exact: true }).element();
  expect(getComputedStyle(chip).textOverflow).toBe('ellipsis');
  const textRect = chip.getBoundingClientRect();
  const background = document.elementFromPoint(
    textRect.left - 6,
    (textRect.top + textRect.bottom) / 2,
  );
  if (!background) throw new Error('Missing chip background');
  const chipRect = background.getBoundingClientRect();
  const controlRect = bar()
    .getByRole('button', { name: 'Pause demo' })
    .element()
    .getBoundingClientRect();
  expect(chipRect.top).toBeGreaterThanOrEqual(controlRect.top);
  expect(chipRect.bottom).toBeLessThanOrEqual(controlRect.bottom);
  await reach('R');
  const caption = bar().getByText('R', { exact: true }).element();
  expect(isInaccessible(caption)).toBe(true);
  expect(caption.closest(`[${CONTROL_ATTRIBUTE}]`)).toBe(bar().element());
  await reach('Revenue');
  await playUntil(bar().getByRole('button', { name: 'Replay demo' }));
  expect(recorded.captions()).toEqual([
    '',
    'Grouped column',
    'Title',
    'Title R',
    'Title Re',
    'Title Rev',
    'Title Reve',
    'Title Reven',
    'Title Revenu',
    'Title Revenue',
    '',
  ]);
});

test('places short typed text at the field edge with the caret after it', async () => {
  await setup();
  const screen = await render(<Fixture />);
  screen.container.style.width = '320px';
  await reach('R');
  const start = bar().getByText('R', { exact: true }).element().getBoundingClientRect().left;
  await reach('Revenue');
  const text = bar().getByText('Revenue', { exact: true }).element();
  const rect = text.getBoundingClientRect();
  expect(Math.abs(rect.left - start)).toBeLessThanOrEqual(1);
  expect(Math.abs(caretAfter(text).left - rect.right)).toBeLessThanOrEqual(1);
});

test('keeps the end of a long typed caption and its caret inside the bar', async () => {
  await setup();
  const script = [click({ role: 'textbox', name: 'Title' }), wait(1000)];
  const screen = await render(<Fixture script={script} initial={LONG} />);
  screen.container.style.width = '320px';
  await expect.element(bar()).toBeVisible();
  const height = bar().element().getBoundingClientRect().height;
  await reach(LONG);
  expect(bar().element().getBoundingClientRect().height).toBe(height);
  expect(
    bar().getByRole('button', { name: 'Pause demo' }).element().getBoundingClientRect().height,
  ).toBeGreaterThanOrEqual(44);
  const fieldText = bar().getByText(LONG, { exact: true }).element();
  const range = document.createRange();
  range.setStart(fieldText.firstChild!, 115);
  range.setEnd(fieldText.firstChild!, 120);
  const end = range.getBoundingClientRect();
  const root = bar().element().getBoundingClientRect();
  expect(document.elementFromPoint(end.left + 1, (end.top + end.bottom) / 2)).toBe(fieldText);
  expect(caretAfter(fieldText).right).toBeLessThanOrEqual(root.right);
  expect(root.width).toBeLessThanOrEqual(320);
});

test('keeps short text and its caret visible when its label is long', async () => {
  await setup();
  const label = 'L'.repeat(200);
  const script = [click({ role: 'textbox', name: 'Title' }, { caption: label }), wait(1000)];
  const screen = await render(<Fixture script={script} initial="Revenue" />);
  screen.container.style.width = '360px';
  await reach('Revenue');
  const labelElement = bar().getByText(label, { exact: true }).element();
  const text = bar().getByText('Revenue', { exact: true }).element();
  const rect = text.getBoundingClientRect();
  expect(labelElement.scrollWidth).toBeGreaterThan(labelElement.clientWidth);
  expect(getComputedStyle(labelElement).textOverflow).toBe('ellipsis');
  expect(document.elementFromPoint(rect.left + 1, (rect.top + rect.bottom) / 2)).toBe(text);
  expect(caretAfter(text).right).toBeLessThanOrEqual(bar().element().getBoundingClientRect().right);
});

test.each([false, true])(
  'keeps its height and pointer-sized control as captions change (coarse: %s)',
  async (coarse) => {
    await setup(coarse);
    const screen = await render(<Fixture />);
    screen.container.style.width = '320px';
    await expect.element(bar()).toBeVisible();
    const height = bar().element().getBoundingClientRect().height;
    expect(
      bar().getByRole('button', { name: 'Pause demo' }).element().getBoundingClientRect().height,
    ).toBe(coarse ? 44 : 32);
    await reach('Revenue');
    expect(bar().element().getBoundingClientRect().height).toBe(height);
    expect(bar().element().scrollWidth).toBeLessThanOrEqual(bar().element().clientWidth);
  },
);

test.each([false, true])('sticks within its chart block (grid: %s)', async (grid) => {
  await setup();
  await render(<Fixture grid={grid} tall />);
  await expect.element(bar()).toBeVisible();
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

test('shows a drag caption as a chip', async () => {
  await setup();
  const script = [drag({ role: 'button', name: 'Grouped column' }, { x: 10, y: 0 }, 100)];
  await render(<Fixture script={script} />);
  await reach('Grouped column');
  expect(
    getComputedStyle(bar().getByText('Grouped column', { exact: true }).element()).textOverflow,
  ).toBe('ellipsis');
});
