/**
 * The pinned hero chart in Chromium, part one: pin restore, compact labels, and the phone keyboard (viewport resizes and
 * focus) around the Title field.
 * Real operations, the real chart drawn through `mountVisualization` and the real pointer player, with held timeouts and
 * condition waits as in the other desk files. Shared fixtures are in desk.test-support.tsx.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
// The page's base styles and tokens, as BaseLayout loads them.
import '../../../styles/global.css';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { COARSE_POINTER_QUERY, PINNED_KEYBOARD_SETTLE_MS } from '../../../demo';
import { holdClock, pinnedChart, pinnedDrawing } from '../../../demo/test/landing-demo';
import { DESK_TITLE } from '../../../landing/desk';
import { chartSvg } from '../../../test/chart-svg';
import { phoneDesk, scrollTabsTo, showInspector, touchPointer } from './desk.test-support';

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the pinned hero chart', () => {
  test('returning after the panel scrolls far out of view restores the pin and follows a Title edit', async () => {
    const desk = await phoneDesk();
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    await expect
      .poll(() => pinnedDrawing().element().getAttribute('aria-label'))
      .toBe(
        `Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      );

    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    await expect.element(pinnedChart()).not.toBeVisible();
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const title = 'A returning reader edits the title';
    await userEvent.fill(desk.getByRole('textbox', { name: 'Title' }), title);
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toHaveValue(title);
    await expect
      .poll(() => pinnedDrawing().element().getAttribute('aria-label'))
      .toBe(
        `Line chart showing ${title} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      );
    await expect
      .element(pinnedDrawing().getByText(/^A\s*returning\s*reader\s*edits\s*the\s*title$/))
      .toBeVisible();
  });

  test('at 375 by 812 compact grouped columns label only the highlighted series and none without a highlight', async () => {
    const desk = await phoneDesk(375, 812);
    await userEvent.click(desk.getByRole('tab', { name: 'Chart type' }));
    scrollTabsTo(desk, 330);
    await userEvent.click(desk.getByRole('button', { name: 'Grouped column' }));
    await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const values = () =>
      pinnedDrawing()
        .getByText(/^\$[\d,]+$/)
        .elements()
        .filter((label) => label.checkVisibility())
        .map((label) => label.textContent);
    await expect.poll(values).toEqual(['$280', '$386', '$470', '$514', '$574', '$638']);
    const highlight = desk.getByRole('group', { name: 'Highlight' });
    await userEvent.click(highlight.getByText('Amazon', { exact: true }));
    await expect
      .element(desk.getByRole('checkbox', { name: 'Highlight Amazon' }))
      .not.toBeChecked();
    await expect.poll(values).toEqual([]);
    await userEvent.click(highlight.getByText('Apple', { exact: true }));
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Apple' })).toBeChecked();
    await expect.poll(values).toEqual(['$268', '$296', '$378', '$387', '$387', '$396']);
    await expect
      .element(
        pinnedDrawing().getByText(/^Amazon\s*now\s*outsells\s*Apple\s*and\s*Meta\s*combined$/),
      )
      .toBeVisible();
    await pinnedChart().screenshot({ path: '../../../../../../.vitest/hero-seven-labels.png' });
  });

  test('page.viewport stands in for a keyboard settling around a low focused Title, then leaves manual scrolling alone', async () => {
    const desk = await phoneDesk(375, 844);
    const field = desk.getByRole('textbox', { name: 'Title' });
    window.scrollTo({
      top: field.element().getBoundingClientRect().top + window.scrollY - 400,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).not.toBeVisible();
    await userEvent.fill(field, 'Keyboard title');
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 400,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).not.toBeVisible();
    const viewport = window.visualViewport;
    if (!viewport) throw new Error('Chromium did not expose its visual viewport.');
    const resize = async (height: number) => {
      const resized = new Promise<void>((resolve) =>
        viewport.addEventListener('resize', () => resolve(), { once: true }),
      );
      await page.viewport(375, height);
      await resized;
    };
    const position = () => ({
      scrollY: window.scrollY,
      title: field.element().getBoundingClientRect().top,
    });
    const checkFrames = async () => {
      const before = position();
      await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
      expect(position()).toEqual(before);
      for (let frame = 0; frame < 3; frame++) {
        await new Promise(requestAnimationFrame);
        expect(position()).toEqual(before);
      }
    };
    const aligned = () => {
      const title = field.element().getBoundingClientRect();
      const box = pinnedChart().element().getBoundingClientRect();
      return { gap: Math.round(title.top - box.bottom), inside: title.bottom <= innerHeight };
    };
    holdClock();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}{ArrowRight}');
    const low = position();
    await vi.advanceTimersByTimeAsync(160);
    expect(position()).toEqual(low);
    await resize(500);
    // Safari pans about 250ms after the resize, without another height change.
    await vi.advanceTimersByTimeAsync(250);
    expect(position()).toEqual(low);
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 430,
      behavior: 'instant',
    });
    viewport.dispatchEvent(new Event('scroll'));
    const panned = position();
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS - 1);
    expect(position()).toEqual(panned);
    // Resizing again restarts the quiet interval, even with the same chart height.
    await resize(480);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS - 1);
    expect(position()).toEqual(panned);
    await vi.advanceTimersByTimeAsync(1);
    expect(window.scrollY).toBeGreaterThan(low.scrollY);
    await expect.element(pinnedChart()).toBeVisible();
    await expect.poll(aligned).toEqual({ gap: 8, inside: true });
    expect(chartSvg(pinnedDrawing().element()).getBoundingClientRect().height).toBe(256);
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard('X');
    await expect.element(field).toHaveValue('Keyboard titleX');
    await expect.element(pinnedDrawing().getByText('Keyboard titleX')).toBeVisible();
    const settleCovered = async (height: number, chartHeight: number) => {
      window.scrollBy({ top: 60, behavior: 'instant' });
      await checkFrames();
      expect(field.element().getBoundingClientRect().top).toBeLessThan(
        pinnedChart().element().getBoundingClientRect().bottom,
      );
      const covered = position();
      await resize(height);
      expect(position()).toEqual(covered);
      await new Promise(requestAnimationFrame);
      expect(position()).toEqual(covered);
      await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS - 1);
      expect(position()).toEqual(covered);
      await vi.advanceTimersByTimeAsync(1);
      expect(window.scrollY).toBeLessThan(covered.scrollY);
      await expect.poll(aligned).toEqual({ gap: 8, inside: true });
      await expect.element(pinnedChart()).toBeVisible();
      expect(chartSvg(pinnedDrawing().element()).getBoundingClientRect().height).toBe(chartHeight);
    };
    // Changing the chart's own height must preserve the settle timer, including on keyboard close.
    await settleCovered(450, 250);
    await settleCovered(844, 256);
    window.scrollBy({ top: -40, behavior: 'instant' });
    viewport.dispatchEvent(new Event('scroll'));
    await checkFrames();
    expect(Math.round(field.element().getBoundingClientRect().top)).toBe(
      Math.round(pinnedChart().element().getBoundingClientRect().bottom) + 48,
    );
  });

  test('a fine pointer can focus a fully visible Title without a delayed page scroll', async () => {
    await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: false });
    const desk = await phoneDesk(375, 812);
    const field = desk.getByRole('textbox', { name: 'Title' });
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 400,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).not.toBeVisible();
    await expect.poll(() => matchMedia(COARSE_POINTER_QUERY).matches).toBe(false);
    const position = () => ({ scrollY, title: field.element().getBoundingClientRect().top });
    const before = position();
    holdClock();
    await userEvent.click(field);
    expect(position()).toEqual(before);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
    expect(position()).toEqual(before);
    await expect.element(field).toHaveFocus();
    await expect.element(pinnedChart()).not.toBeVisible();
  });

  test.each([
    'touchEnd',
    'touchCancel',
  ] as const)('viewport resizing stays reader-owned until %s releases the touch', async (end) => {
    const session = await touchPointer();
    const desk = await phoneDesk(375, 812);
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.click(field);
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 400,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).not.toBeVisible();
    const viewport = window.visualViewport;
    if (!viewport) throw new Error('Chromium did not expose its visual viewport.');
    const resize = async (height: number) => {
      const resized = new Promise<void>((resolve) =>
        viewport.addEventListener('resize', () => resolve(), { once: true }),
      );
      await page.viewport(375, height);
      await resized;
    };
    holdClock();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    const rect = field.element().getBoundingClientRect();
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: rect.left + 10, y: rect.top + 10 }],
    });
    const before = { scrollY, title: field.element().getBoundingClientRect().top };
    await resize(480);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
    expect({ scrollY, title: field.element().getBoundingClientRect().top }).toEqual(before);
    await session.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] });
    viewport.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
    expect({ scrollY, title: field.element().getBoundingClientRect().top }).toEqual(before);
    await resize(460);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS);
    expect(scrollY).toBeGreaterThan(before.scrollY);
    await expect.element(pinnedChart()).toBeVisible();
    await expect.element(field).toHaveFocus();
    expect(
      Math.round(
        field.element().getBoundingClientRect().top -
          pinnedChart().element().getBoundingClientRect().bottom,
      ),
    ).toBe(8);
  });

  test('text focus opens a keyboard window even without a viewport resize', async () => {
    await touchPointer();
    const desk = await phoneDesk(375, 500);
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.fill(field, 'Focus title');
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 400,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).not.toBeVisible();
    const viewport = window.visualViewport;
    if (!viewport) throw new Error('Chromium did not expose its visual viewport.');
    holdClock();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}{ArrowRight}');
    await vi.advanceTimersByTimeAsync(250);
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 430,
      behavior: 'instant',
    });
    viewport.dispatchEvent(new Event('scroll'));
    const before = { scrollY, title: field.element().getBoundingClientRect().top };
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS - 1);
    expect({ scrollY, title: field.element().getBoundingClientRect().top }).toEqual(before);
    await vi.advanceTimersByTimeAsync(1);
    expect(scrollY).toBeGreaterThan(before.scrollY);
    await expect.element(pinnedChart()).toBeVisible();
    await expect.element(field).toHaveFocus();
    await expect.element(pinnedDrawing().getByText('Focus title')).toBeVisible();
    expect(
      Math.round(
        field.element().getBoundingClientRect().top -
          pinnedChart().element().getBoundingClientRect().bottom,
      ),
    ).toBe(8);
  });
});
