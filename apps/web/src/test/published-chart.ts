/**
 * Mounts a saved chart spec the way a published embed draws it: the plain OpenChart mount with no
 * editor reader attached, so hovering shows the engine tooltip readers see.
 */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { createChart } from '@opendata-ai/openchart-vanilla';
import { onTestFinished } from 'vitest';
import { page } from 'vitest/browser';

export function mountPublishedChart(spec: ChartSpec, size = { width: 640, height: 400 }) {
  const container = document.createElement('div');
  container.style.width = `${size.width}px`;
  container.style.height = `${size.height}px`;
  document.body.append(container);
  const chart = createChart(container, spec, { darkMode: 'off' });
  onTestFinished(() => {
    chart.destroy();
    container.remove();
  });
  return page.elementLocator(container);
}
