/**
 * The maps section's island in Chromium: the real US states boundaries loaded through the site's
 * map seam, the choropleth made by core's operations and drawn by OpenChart through
 * `mountVisualization`. The built page's lazy loading, layout shift, axe and no-JS checks are in
 * e2e/landing-maps.spec.ts.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { describe, expect, it, onTestFinished } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { region } from '../../../demo/test/landing-demo';
import { MapsDemo } from './MapsDemo';
import { STATE_UNEMPLOYMENT } from './state-unemployment';

/** Every state's and DC's accessible name on the map, as OpenChart writes it, sorted. */
const REGION_NAMES = STATE_UNEMPLOYMENT.map(
  ({ State, Rate }) => `${State}: ${Rate.toFixed(1)}`,
).sort();

/** The island with a stand-in for its still, inside a named region, as the page places it. */
async function renderIsland(label: string) {
  await render(
    <section aria-label={label}>
      <MapsDemo>
        <svg role="img" aria-label="The maps still" />
      </MapsDemo>
    </section>,
  );
  const island = region(label);
  await expect.poll(() => island.getByRole('listitem').all()).toHaveLength(REGION_NAMES.length);
  return island;
}

/** The accessible names of the regions drawn in `island`, sorted. */
async function regionNames(island: ReturnType<typeof region>) {
  const items = await island.getByRole('listitem').all();
  return items.map((item) => item.element().getAttribute('aria-label') ?? '').sort();
}

describe('the maps section', () => {
  it('draws every state and DC from the table, matched by name, and replaces the still', async () => {
    const island = await renderIsland('Live map');
    expect(await regionNames(island)).toEqual(REGION_NAMES);
    await expect
      .element(island.getByRole('img', { name: 'The maps still' }))
      .not.toBeInTheDocument();
    // The title wraps into lines of one text element, with no space kept at a break.
    const title = island.getByText('Unemployment ranged from', { exact: false });
    await expect.element(title).toBeVisible();
    expect(title.element().closest('text')?.textContent?.replace(/\s+/g, '')).toBe(
      'Unemploymentrangedfrom2.0%inSouthDakotato5.4%inDC',
    );
    const source = island.getByText('Bureau of Labor Statistics', { exact: false });
    await expect.element(source).toBeVisible();
    const sourceText = source.element().closest('text');
    expect(sourceText?.textContent?.replace(/\s+/g, '')).toBe(
      'BureauofLaborStatistics,LocalAreaUnemploymentStatistics,October2026(preliminary),seasonallyadjusted',
    );
    expect(sourceText?.closest('a')?.getAttribute('href')).toBe(
      'https://www.bls.gov/web/laus/laumstrk.htm',
    );
  });

  it('shows a state’s rate when the reader points at it', async () => {
    const island = await renderIsland('Hovered map');
    const tooltip = island.getByRole('tooltip');
    await expect.element(tooltip).not.toBeInTheDocument();
    await userEvent.hover(island.getByRole('listitem', { name: 'Texas: 4.4' }));
    await expect.element(tooltip).toBeVisible();
    expect(tooltip.element().textContent).toBe('RegionTexasRate4.4');
  });

  it('lets a keyboard reader tab into the map and move from state to state', async () => {
    const island = await renderIsland('Keyboard map');
    const before = document.createElement('button');
    before.textContent = 'Before the map';
    document.body.prepend(before);
    onTestFinished(() => before.remove());
    // Keep the pointer off the map, so only the keyboard opens a tooltip.
    await userEvent.hover(before);
    before.focus();
    await userEvent.keyboard('{Tab}');
    const focused = () => document.activeElement?.getAttribute('aria-label') ?? '';
    const tooltip = island.getByRole('tooltip');
    // OpenChart makes the first region in its order the map's one tab stop.
    expect(focused()).toBe('Alabama: 3.5');
    await expect.element(tooltip).toBeVisible();
    expect(tooltip.element().textContent).toBe(
      'RegionAlabamaRate3.5Color range3.5 inclusive to 4.1 exclusive',
    );
    await userEvent.keyboard('{ArrowRight}');
    const next = focused();
    expect(next).not.toBe('Alabama: 3.5');
    expect(REGION_NAMES).toContain(next);
    const [state = '', rate = ''] = next.split(': ');
    await expect.poll(() => tooltip.element().textContent).toContain(`Region${state}Rate${rate}`);
  });
});
