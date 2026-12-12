/**
 * A region clicked on a map takes keyboard focus, so the reader's next arrow key or Tab carries on
 * from that region. Tab forward already left the map from the click's place in the page; Shift+Tab
 * and the arrow keys started over from the first region. The map is a choropleth core builds on
 * its hand-made states, drawn through the mount contract and real OpenChart.
 */
import '@opendata-ai/openchart-core/styles.css';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { choroplethProject } from '@openstudio/core/test/fixtures/map-geographies';
import { expect, onTestFinished, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { mountVisualization } from './index';

/**
 * A choropleth drawn without an entrance after a button, all removed when the test ends.
 * Resolves with the regions in the order the arrow keys walk them (the order OpenChart drew them),
 * which a hovered region's raise to the top does not change.
 */
async function mountedMap(): Promise<Element[]> {
  const host = document.createElement('div');
  const container = document.createElement('div');
  container.style.width = '480px';
  container.style.height = '320px';
  const before = document.createElement('button');
  before.textContent = 'Before the map';
  host.append(before, container);
  document.body.append(host);
  const spec = { ...choroplethProject().spec, animation: false } as SupportedSpec;
  const mounted = mountVisualization(container, spec, {
    darkMode: 'off',
    interaction: 'read',
    reader: false,
  });
  onTestFinished(() => {
    mounted.destroy();
    host.remove();
  });
  await mounted.whenDrawn();
  // OpenChart gives regions the role listitem and their name; it draws no list to scope them by.
  return page.getByRole('listitem').elements();
}

/** The accessible name of the focused element. */
function focusedName(): string | null {
  const focused = document.activeElement;
  return focused?.getAttribute('aria-label') ?? focused?.textContent ?? null;
}

/** California, a region large enough that a click at its middle lands on it, and its place in `regions`. */
function california(regions: Element[]): { region: Element; index: number } {
  const index = regions.findIndex((region) =>
    region.getAttribute('aria-label')?.startsWith('California'),
  );
  const region = regions[index];
  if (!region) throw new Error('The map draws no California.');
  return { region, index };
}

test('the arrow key after a click on a region moves to the region after it', async () => {
  const regions = await mountedMap();
  const { region, index } = california(regions);
  await userEvent.click(region);
  await expect.poll(focusedName).toBe(region.getAttribute('aria-label'));
  await userEvent.keyboard('{ArrowRight}');
  expect(focusedName()).toBe(regions[index + 1]?.getAttribute('aria-label'));
  expect(page.getByRole('listitem').elements()).toContain(document.activeElement);
  expect(focusedName()).not.toBe(region.getAttribute('aria-label'));
});

test('Shift+Tab after a click on a region leaves the map for what comes before it', async () => {
  const regions = await mountedMap();
  await userEvent.click(california(regions).region);
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(focusedName()).toBe('Before the map');
});
