import type { ComponentType } from 'react';
import { expect, onTestFinished } from 'vitest';
import { type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { preferReducedMotion, region } from '../../demo/test/landing-demo';

/**
 * A real phone island with enough surrounding page to scroll past both chart and fields. Renders
 * `Island` and returns its region once the chart and the parts group are drawn.
 */
export async function pinnedIsland(Island: ComponentType<{ label: string }>) {
  await page.viewport(375, 812);
  preferReducedMotion();
  onTestFinished(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.documentElement.classList.remove('dark', 'light');
  });
  await render(
    <div style={{ paddingBlock: 1000 }}>
      <Island label="Pinned fields" />
    </div>,
  );
  const island = region('Pinned fields');
  await expect
    .element(island.getByRole('img', { name: /^Line chart showing/ }))
    .toBeInTheDocument();
  await expect
    .element(island.getByRole('group', { name: 'Parts of the chart' }))
    .toBeInTheDocument();
  return island;
}

/** The contract reads the same fields and drawing name in SSR and live output. */
export function contractRead<Panel>(island: Locator, panelOf: (island: Locator) => Panel) {
  return {
    panel: panelOf(island),
    chart: island
      .getByRole('img', { name: /^Line chart showing/ })
      .element()
      .getAttribute('aria-label'),
  };
}
