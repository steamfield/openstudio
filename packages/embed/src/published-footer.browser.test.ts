/** A hosted page's footer and unavailable panel inside the measured container, drawn by the real runtime. */
import '@opendata-ai/openchart-vanilla/styles.css';
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject } from '@openstudio/core/project';
import { publishedVersion } from '@openstudio/core/published-folder';
import { unavailablePage } from '@openstudio/core/published-page';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { expect, onTestFinished, test, vi } from 'vitest';
import { reportHeight, startEmbed } from './runtime';
import { heights } from './runtime.test-support';

const RUNTIME = 'a'.repeat(64);

/** The stable page of a revenue chart with Get the data on, as publishedVersion writes it. */
function publishedPage(playback = false): string {
  const offered = applyOperation(
    newProject({ ...revenueSpec, animation: false }),
    { name: 'published.setGetTheData', input: { columns: ['year', 'revenue'] } },
    { now: () => 0, newId: () => 'id' },
  );
  if (!offered.ok) throw new Error(offered.message);
  const { files } = publishedVersion(
    playback
      ? { ...monthlyRates(), sequence: { ...springSequence(), start: 'manual' } }
      : offered.project,
    {
      publicId: 'Xy7pQ2mN9k',
      version: 1,
      base: `${window.location.origin}/`,
      manifest: {
        runtime: RUNTIME,
        loader: 'embed.js',
        entry: 'runtime/runtime.js',
        styles: 'runtime/openchart.css',
        files: [],
      },
      assets: ['embed.js', 'runtime/runtime.js', 'runtime/openchart.css'].map((path) => ({
        path,
        bytes: new Uint8Array(),
      })),
      fonts: [],
      fallback: { width: 640, height: 397, bytes: new Uint8Array() },
      noindex: true,
      csv: () => 'year,revenue',
    },
  );
  const stable = files.find((file) => file.key === 'c/Xy7pQ2mN9k/index.html')?.contents;
  if (typeof stable !== 'string') throw new Error('Missing the stable page.');
  return stable;
}

/** Moves the page's styles, embed container and chart document into this document, removed after the test. */
function insert(html: string): HTMLElement {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const nodes = [
    ...parsed.querySelectorAll('style'),
    ...['openstudio-embed', 'openstudio-chart'].flatMap((id) => parsed.getElementById(id) ?? []),
  ].map((node) => document.adoptNode(node));
  document.body.append(...nodes);
  const margin = document.body.style.margin;
  onTestFinished(() => {
    for (const node of nodes) node.remove();
    document.body.style.margin = margin;
  });
  const container = document.getElementById('openstudio-embed');
  if (!container) throw new Error('Missing #openstudio-embed.');
  container.style.width = '640px';
  return container;
}

const childTags = (container: HTMLElement) => [...container.children].map((child) => child.tagName);

test('keeps the footer under the drawn chart and its data link, and counts it in the reported height', async () => {
  const container = insert(publishedPage());
  const messages = heights();
  onTestFinished(await startEmbed());
  await expect.poll(() => childTags(container)).toEqual(['DIV', 'A', 'FOOTER']);
  expect(container.querySelector('footer')?.textContent).toBe('Made with OpenStudio');
  expect(container.querySelector('svg')).not.toBeNull();
  await expect
    .poll(() => messages.at(-1)?.height)
    .toBe(Math.ceil(container.getBoundingClientRect().height));
  const footer = container.querySelector('footer')?.getBoundingClientRect();
  expect(footer?.bottom).toBe(container.getBoundingClientRect().bottom);
});

test('keeps the footer after the fallback when the chart cannot be drawn', async () => {
  const container = insert(publishedPage());
  const chart = document.getElementById('openstudio-chart');
  if (chart) chart.textContent = '{"format":"something else"}';
  const messages = heights();
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => logged.mockRestore());
  onTestFinished(await startEmbed());
  expect(logged).toHaveBeenCalledOnce();
  expect(childTags(container)).toEqual(['IMG', 'FOOTER']);
  await expect
    .poll(() => messages.at(-1)?.height)
    .toBe(Math.ceil(container.getBoundingClientRect().height));
});

test('reports the unavailable panel at the chart’s last height', async () => {
  const container = insert(unavailablePage(437.2, `${window.location.origin}/runtime.js`));
  const messages = heights();
  onTestFinished(reportHeight());
  expect(container.textContent).toBe('This chart is no longer available');
  await expect.poll(() => messages).toEqual([{ type: 'openstudio:height', height: 438 }]);
});

test('keeps the public footer below the sequence controls', async () => {
  const container = insert(publishedPage(true));
  onTestFinished(await startEmbed());
  expect(childTags(container)).toEqual(['DIV', 'DIV', 'FOOTER']);
  expect(container.children[1].getAttribute('aria-label')).toBe('Chart playback');
  expect(container.lastElementChild?.textContent).toBe('Made with OpenStudio');
});
