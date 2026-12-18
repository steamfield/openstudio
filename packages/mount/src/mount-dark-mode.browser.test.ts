/** The host-facing mount contract for dark mode: in-place changes, survival across updates and failed draws. */
import '@opendata-ai/openchart-core/styles.css';
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { bars, map, mount, table } from './mount.test-support';

const pairedTheme = { colors: { background: { light: '#ffffff', dark: '#111111' } } };

function background(container: HTMLElement) {
  const svg = container.querySelector('svg');
  const rect = svg?.querySelector(':scope > rect');
  if (!rect) throw new Error('Missing SVG background');
  return rect.getAttribute('fill');
}

test('a chart changes dark mode without replacing its SVG or replaying entrance', async () => {
  const spec = { ...bars, animation: { enter: { trigger: 'mount' as const } } };
  const { container, mounted } = mount({ ...spec, theme: pairedTheme });
  await expect.poll(() => container.querySelector('svg'), { timeout: 5000 }).not.toBeNull();
  const svg = container.querySelector('svg');
  expect(background(container)).toBe('#ffffff');
  await expect.poll(() => svg?.getAnimations({ subtree: true }).length, { timeout: 5000 }).toBe(0);
  mounted.setDarkMode('force');
  await expect.poll(() => background(container)).toBe('#111111');
  expect(container.querySelector('svg')).toBe(svg);
  expect(svg?.getAnimations({ subtree: true })).toEqual([]);
  expect(svg?.classList.contains('oc-animate')).toBe(false);
  mounted.setDarkMode('off');
  await expect.poll(() => background(container)).toBe('#ffffff');
  expect(container.querySelector('svg')).toBe(svg);
});

test('a map changes dark mode without replaying entrance', async () => {
  const { container, mounted } = mount({
    ...map,
    animation: { enter: { trigger: 'mount' } },
    theme: pairedTheme,
  });
  // One wait covers the first draw and its entrance: the map renderer loads on first use, so the
  // draw alone can outlast the mount project's 1 s poll default on a loaded host.
  await expect
    .poll(
      () => {
        const svg = container.querySelector('svg');
        return (
          svg &&
          !svg.style.getPropertyValue('--oc-play-state') &&
          svg.getAnimations({ subtree: true }).length === 0
        );
      },
      { timeout: 5000 },
    )
    .toBe(true);
  expect(background(container)).toBe('#ffffff');
  mounted.setDarkMode('force');
  await expect.poll(() => background(container)).toBe('#111111');
  const svg = container.querySelector('svg');
  expect(svg?.classList.contains('oc-animate')).toBe(false);
  expect(svg?.getAnimations({ subtree: true })).toEqual([]);
  mounted.setDarkMode('off');
  await expect.poll(() => background(container)).toBe('#ffffff');
});

test('a table keeps its reader sort when dark mode changes', async () => {
  const { container, mounted } = mount({ ...table, theme: pairedTheme });
  await mounted.whenDrawn();
  const rows = () =>
    page
      .getByRole('row')
      .elements()
      .map((row) => row.textContent);
  const fill = () => {
    const wrapper = container.querySelector('.oc-table-wrapper');
    return wrapper ? getComputedStyle(wrapper).backgroundColor : '';
  };
  expect(rows()).toEqual(['namevalue', 'A10', 'B20']);
  expect(fill()).toBe('rgb(255, 255, 255)');
  // The column is already shown sorted ascending, so one press flips it.
  (await page.getByRole('columnheader', { name: /name/ }).element()).focus();
  await userEvent.keyboard('{Enter}');
  await expect.poll(rows).toEqual(['namevalue', 'B20', 'A10']);
  mounted.setDarkMode('force');
  await expect.poll(fill).toBe('rgb(17, 17, 17)');
  expect(rows()).toEqual(['namevalue', 'B20', 'A10']);
});

test('a table keeps dark mode when interaction remounts it', async () => {
  const { container, mounted } = mount({ ...table, theme: pairedTheme });
  await mounted.whenDrawn();
  mounted.setDarkMode('force');
  mounted.setInteraction('select');
  const wrapper = container.querySelector('.oc-table-wrapper');
  if (!wrapper) throw new Error('Missing remounted table');
  expect(getComputedStyle(wrapper).backgroundColor).toBe('rgb(17, 17, 17)');
});

test('dark mode survives updates and recovery from a failed update', async () => {
  const errors: (string | null)[] = [];
  const spec = { ...bars, theme: pairedTheme };
  const { container, mounted } = mount(spec, { onError: (message) => errors.push(message) });
  await mounted.whenDrawn();
  expect(background(container)).toBe('#ffffff');
  mounted.setDarkMode('force');
  await expect.poll(() => background(container)).toBe('#111111');
  mounted.update({ ...spec, chrome: { title: 'Updated' } });
  await mounted.whenDrawn();
  expect(background(container)).toBe('#111111');
  mounted.update({
    ...spec,
    labels: { placement: 'column' },
    data: [
      { name: 'A', value: 10 },
      { name: 'A', value: 20 },
    ],
  });
  expect(errors.at(-1)).toBe(
    'Invalid spec:\n/labels/placement: Spec error: column requires a simple horizontal bar with one value per category in each facet; grouped, stacked and ranged bars are unsupported',
  );
  mounted.update({ ...spec, chrome: { title: 'Recovered dark' } });
  await mounted.whenDrawn();
  await expect.element(page.getByText('Recovered dark', { exact: true })).toBeVisible();
  expect(errors.at(-1)).toBeNull();
  expect(background(container)).toBe('#111111');
});

test('changing dark mode after destruction does nothing and never throws', async () => {
  const errors: (string | null)[] = [];
  const { container, mounted } = mount(bars, { onError: (message) => errors.push(message) });
  await mounted.whenDrawn();
  expect(container.querySelector('svg')).not.toBeNull();
  mounted.destroy();
  const before = [...errors];
  expect(() => mounted.setDarkMode('force')).not.toThrow();
  expect(container.querySelector('svg')).toBeNull();
  expect(errors).toEqual(before);
});

test('setting the current dark mode does not redraw', async () => {
  const onDrawn = vi.fn();
  const { mounted } = mount(bars, { darkMode: 'force', onDrawn });
  await mounted.whenDrawn();
  expect(onDrawn).toHaveBeenCalled();
  const before = onDrawn.mock.calls.length;
  mounted.setDarkMode('force');
  await Promise.resolve();
  expect(onDrawn).toHaveBeenCalledTimes(before);
});

test('a dark mode draw failure is reported and the next update mounts in the new mode', async () => {
  const errors: (string | null)[] = [];
  const spec: ChartSpec = {
    width: 320,
    height: 240,
    mark: 'point',
    animation: false,
    // Exactly 1,001 points force the canvas path whose detached SVG must report a draw failure.
    data: Array.from({ length: 1001 }, (_, x) => ({ x, y: x % 11 })),
    encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
    theme: pairedTheme,
  };
  const { container, mounted } = mount(spec, { onError: (error) => errors.push(error) });
  await mounted.whenDrawn();
  expect(container.querySelector('svg')?.getAttribute('data-theme')).toBe('light');
  const svg = container.querySelector('svg');
  if (!svg) throw new Error('Missing chart SVG');
  const detached = document.createElement('div');
  detached.append(svg);
  expect(mounted.layout?.markRenderMode).toBe('canvas');
  mounted.setDarkMode('force');
  expect(errors.at(-1)).toBe(
    "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.",
  );
  expect(mounted.layout).toBeNull();
  mounted.update({ ...spec, chrome: { title: 'Recovered after switch' } });
  await mounted.whenDrawn();
  expect(errors.at(-1)).toBeNull();
  expect(container.querySelector('svg')?.getAttribute('data-theme')).toBe('dark');
  await expect.element(page.getByText('Recovered after switch', { exact: true })).toBeVisible();
});
