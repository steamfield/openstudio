/**
 * Shared helpers for the WalkthroughIsland browser tests: the mount, button and control lookups, the seek gate and the announcement recorder.
 */

import { expect } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { DemoCheckpoint } from '../player/script';
import { type FixtureOptions, WalkthroughFixture } from '../test/fixture/WalkthroughFixture';
import { WALKTHROUGH_TITLE } from '../test/fixture/walkthrough-fixture';
import { FAST_TIMING } from '../test/timing';

export const SLOW = { ...FAST_TIMING, perCharacterMs: 200 };

export async function mount(options: FixtureOptions = {}) {
  const label = options.label ?? WALKTHROUGH_TITLE;
  await render(<WalkthroughFixture label={label} timing={FAST_TIMING} {...options} />);
  return page.getByRole('group', { name: `Walkthrough: ${WALKTHROUGH_TITLE}` }).last();
}

export const button = (island: Locator, name: string) =>
  island.getByRole('button', { name, exact: true });

export const control = (island: Locator, name: string) => button(island, `${name} demo`);

/** What the reader sees of the panel and the step list. */
export function read(island: Locator) {
  return {
    title: (island.getByRole('textbox', { name: 'Title' }).element() as HTMLInputElement).value,
    subtitle: (island.getByRole('textbox', { name: 'Subtitle' }).element() as HTMLInputElement)
      .value,
    undo: island.getByRole('button', { name: /^(Undo:|Nothing to undo)/ }).element().textContent,
    current: island
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .findIndex((step) => step.getAttribute('aria-current') === 'step'),
    count: island.getByText(/^\d of 3$/).element().textContent,
  };
}

/**
 * Holds or fails the next seek that lands on a chapter's start, after its checkpoint and redraw,
 * the way a slow or broken redraw would; every other seek goes through at once.
 */
export function seekGate() {
  let next: { calls: number; outcome: () => Promise<void> } | null = null;
  return {
    afterSeek: async (checkpoint: DemoCheckpoint) => {
      const gate = next;
      if (!gate || gate.calls !== checkpoint.calls.length) return;
      next = null;
      await gate.outcome();
    },
    /** Holds the seek to `chapter` (zero-based) until the returned function is called. */
    hold(chapter: number): () => void {
      let open = () => {};
      const held = new Promise<void>((resolve) => (open = resolve));
      next = { calls: chapter, outcome: () => held };
      return () => open();
    },
    /** Makes the seek to `chapter` fail. */
    fail(chapter: number): void {
      next = { calls: chapter, outcome: () => Promise.reject(new Error('The redraw failed.')) };
    },
  };
}

/** Waits for the next frame, by which every promise a just-released seek was holding has run. */
export const afterRelease = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

export const images = (island: Locator) => [...island.element().querySelectorAll('img')];

/** The chart's drawn text naming `title`; the fields hold theirs as values, not text. */
export const chartShows = (island: Locator, title: string) =>
  island
    .getByRole('region', { name: 'Chart' })
    .getByText(title, { exact: true })
    .elements()
    .some((node) => node.checkVisibility({ visibilityProperty: true }));

export async function press(island: Locator, name: string) {
  await expect.element(control(island, name)).toBeVisible();
  (control(island, name).element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
}

export const END = {
  title: 'Visits peak in July',
  subtitle: 'Monthly visitors, 2025',
  undo: 'Undo: Set the title to “Visits peak in July”',
};
