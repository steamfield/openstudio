/** Compares the same regional bars in the editor, exported SVG and reader embed. */
import { embedDocument } from '@openstudio/core/embed-document';
import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import { type StudioProject, updateSpec } from '@openstudio/core/project';
import { chartOf } from '@openstudio/core/spec-kind';
import { applyOk } from '@openstudio/core/test/fixtures/operation-assertions';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { startEmbed } from '@openstudio/embed/runtime';
import { expect, onTestFinished, test } from 'vitest';
import { renderStudio } from '../../test/studio';
import { preview } from '../../test/visualize-step';
import { withImage } from './image-export';

function sales(darkMode: 'off' | 'force') {
  const table = pastedProject(
    dataTable([
      { Region: 'North', '2024': 100 },
      { Region: 'South', '2024': 90 },
      { Region: 'East', '2024': 60 },
      { Region: 'West', '2024': 12 },
    ]),
  );
  const bars = applyOk(table, 'chartType.choose', {
    type: 'bar',
    assignment: { labels: ['Region'], values: ['2024'] },
  }).project;
  const chart = chartOf(bars.spec);
  if (!chart) throw new Error('Expected bars.');
  const before = updateSpec(
    { ...bars, theme: { darkMode } },
    { ...chart, animation: false, labels: { prefix: '$' } },
  );
  return applyOk(before, 'colors.setSeriesColor', {
    ref: 'series:South',
    color: '#f80',
    preserveOthers: true,
  }).project;
}

async function embed(project: StudioProject) {
  const host = document.createElement('div');
  host.id = 'openstudio-embed';
  const script = document.createElement('script');
  script.type = 'application/json';
  script.id = 'openstudio-chart';
  script.textContent = JSON.stringify(embedDocument(project, { runtime: 'test', width: 768 }));
  document.body.append(host, script);
  onTestFinished(() => {
    host.remove();
    script.remove();
  });
  const stop = await startEmbed();
  onTestFinished(stop);
  return host;
}

function drawing(root: Element | Document) {
  const groups = [...root.getElementsByTagName('g')];
  const bars = groups.filter((g) =>
    /^(North|South|East|West):/.test(g.getAttribute('aria-label') ?? ''),
  );
  const labels = [...root.getElementsByTagName('text')]
    .map((t) => t.textContent)
    .filter((t) => t?.startsWith('$'));
  const legend = groups.filter((g) => /legend/i.test(g.getAttribute('aria-label') ?? ''));
  return {
    fills: bars.map((g) => [
      g.getAttribute('aria-label'),
      g.getElementsByTagName('path')[0]?.getAttribute('fill'),
    ]),
    labels,
    legend,
  };
}

test.each(['off', 'force'] as const)(
  'only South changes in preview, image and embed with dark mode %s',
  async (darkMode) => {
    const project = sales(darkMode);
    const studio = await renderStudio({ project });
    const paper = await preview(studio).findElement();
    const svg = await withImage(
      project.spec,
      DEFAULT_IMAGE_OPTIONS,
      768,
      new AbortController().signal,
      { darkMode },
      (mounted) => mounted.export({ format: 'svg', scale: 1 }),
    );
    if (typeof svg !== 'string') throw new Error('Expected an SVG export.');
    const image = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const host = await embed(project);
    const base = darkMode === 'force' ? '#0098ec' : '#005f9a';
    const expected = {
      fills: [
        ['North: 100', base],
        ['South: 90', '#ff8800'],
        ['East: 60', base],
        ['West: 12', base],
      ],
      labels: ['$100', '$90', '$60', '$12'],
      legend: [],
    };
    expect(drawing(image)).toEqual(expected);
    await expect.poll(() => drawing(paper)).toEqual(expected);
    await expect.poll(() => drawing(host)).toEqual(expected);
  },
);
