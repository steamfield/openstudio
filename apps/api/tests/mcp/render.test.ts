import { afterAll, beforeAll, expect, test } from 'bun:test';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '@openstudio/core/export-options';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { measureFor } from '@openstudio/core/render-report/measure';
import { referencePatterns, revenueSpec } from '@openstudio/core/samples/patterns';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { saveChart } from '../../src/mcp/chart-target';
import { mcpClient } from '../helpers/mcp-client';
import { expectedPNG, pngDimensions, render } from './render.test-support';

const fixture = await mcpClient({ era: 'modern', render });
afterAll(() => fixture.client.close());
const project = newProject({ ...structuredClone(revenueSpec), width: 600, height: 400 });
beforeAll(async () => {
  await saveChart(fixture.context, 'chart-1', project, { expectedRevision: null });
});

test.each([
  ['chart', undefined, { width: 600, height: 400 }, { width: 1200, height: 1085 }],
  ['phone', 'phone', { width: 320, height: 400 }, { width: 640, height: 1067 }],
  ['social', 'social', { width: 1200, height: 630 }, { width: 1568, height: 823 }],
  ['custom', { width: 410, height: 290 }, { width: 410, height: 290 }, { width: 820, height: 580 }],
] as const)('render_chart %s matches the published image bytes and scaled viewport', async (name, size, dimensions, pixels) => {
  const result = await fixture.client.callTool({
    name: 'render_chart',
    arguments: { id: 'chart-1', ...(size ? { size } : {}) },
  });
  const picture = result.content[0];
  if (picture?.type !== 'image') throw new Error('Missing PNG picture');
  expect(pngDimensions(picture)).toEqual(pixels);
  const { image } = await expectedPNG(project, dimensions, {
    preset: name === 'social' || name === 'phone' ? name : 'chart',
    fixed: name === 'custom',
  });
  expect({ content: result.content, isError: result.isError }).toEqual({
    content: [image],
    isError: undefined,
  });
});

test('render_chart SVG uses the same image derivation and real font measure', async () => {
  const result = await fixture.client.callTool({
    name: 'render_chart',
    arguments: { id: 'chart-1', format: 'svg', size: 'social' },
  });
  expect({ content: result.content, isError: result.isError }).toEqual({
    content: [
      {
        type: 'text',
        text: renderStaticSVG(
          imageSpec(project.spec, { ...DEFAULT_IMAGE_OPTIONS, size: { preset: 'social' } }),
          {
            width: 1200,
            height: 630,
            darkMode: 'off',
            measureText: (text, size, weight, family, ...options) =>
              render.measure(
                text,
                size,
                weight,
                family ?? resolveTheme(project.spec.theme).fonts.family,
                ...options,
              ),
          },
        ),
      },
    ],
    isError: undefined,
  });
});

test('dark rendering differs from light and matches OpenChart dark output', async () => {
  const result = await fixture.client.callTool({
    name: 'render_chart',
    arguments: { id: 'chart-1', dark: true },
  });
  const { image: dark } = await expectedPNG(project, { width: 600, height: 400 }, { dark: true });
  const { image: light } = await expectedPNG(project, { width: 600, height: 400 });
  expect(dark.data).not.toBe(light.data);
  expect({ content: result.content, isError: result.isError }).toEqual({
    content: [dark],
    isError: undefined,
  });
});

test.each(['table', 'map'] as const)('render_chart draws a saved %s', async (kind) => {
  const pattern = referencePatterns.find(({ id }) => id === kind);
  if (!pattern) throw new Error(`Missing ${kind}`);
  const project = newProject(structuredClone(pattern.spec));
  const id = `chart-${kind}`;
  await saveChart(fixture.context, id, project, { expectedRevision: null });
  const result = await fixture.client.callTool({
    name: 'render_chart',
    arguments: { id, size: { width: 500, height: 400 } },
  });
  const sized: StudioProject = {
    ...project,
    spec:
      'type' in project.spec && project.spec.type === 'table'
        ? { ...project.spec, pagination: false, search: false }
        : { ...project.spec, width: 500, height: 400, chromeLayout: 'subtract' },
  };
  const { image } = await expectedPNG(sized, { width: 500, height: 400 });
  expect({ content: result.content, isError: result.isError }).toEqual({
    content:
      kind === 'table'
        ? [
            { type: 'text', text: '20 rows in saved order, across all pages. Search is ignored.' },
            image,
          ]
        : [image],
    isError: undefined,
  });
});

test.each([
  'modern',
  'legacy',
] as const)('%s renders the same settled Zoom SVG before and after saving without writing a preview', async (era) => {
  const { client, context, store } = await mcpClient({ era, render });
  try {
    const id = 'zoom-picture';
    await saveChart(context, id, monthlyRates(), { expectedRevision: null });
    const before = await store.get(id);
    const operations = [{ name: 'sequence.set', input: { sequence: springSequence() } }];
    const picture = (args: Record<string, unknown>) =>
      client.callTool({
        name: 'render_chart',
        arguments: { id, format: 'svg', size: 'phone', stepId: 'zoom', ...args },
      });
    const proposed = await picture({ revision: 1, operations });
    expect(proposed.isError).toBeFalsy();
    expect(JSON.stringify(proposed.content)).toContain('April low');
    expect(await store.get(id)).toEqual(before);
    const saved = await client.callTool({
      name: 'change_chart',
      arguments: { id, revision: 1, operations, image: false },
    });
    expect(saved.isError).toBeFalsy();
    const settled = await picture({ revision: 2 });
    expect(proposed).toEqual({
      ...settled,
      content: [
        {
          type: 'text',
          text: 'Preview only. No changes saved.\n\nChart: zoom-picture\n\nBase revision: 1',
        },
        ...settled.content,
      ],
    });
    expect((await picture({ revision: 1 })).isError).toBe(true);
    const returned = await picture({ revision: 2, stepId: 'return' });
    const base = await client.callTool({
      name: 'render_chart',
      arguments: { id, revision: 2, format: 'svg', size: 'phone' },
    });
    const svg = (result: typeof returned) => {
      expect(result.isError).toBeUndefined();
      const block = result.content.at(-1);
      if (block?.type !== 'text') throw Error('Expected a settled SVG.');
      expect(block.text).toStartWith('<svg ');
      // OpenChart scopes clip paths to the individual render.
      return block.text.replaceAll(/ocs-[a-z0-9]+-oc-clip-/g, 'oc-clip-');
    };
    const full = svg(returned);
    expect(full).toEqual(svg(base));
    expect(Array.from(full.matchAll(/<g [^>]*data-series="([^"]+)"/g), (m) => m[1])).toEqual([
      'South',
      'North',
      'West',
    ]);
    expect(full).not.toMatch(/Spring|April low/);
  } finally {
    await client.close();
  }
});

test('a named picture refuses missing revisions and unknown step IDs without changing the chart', async () => {
  const { client, context, store } = fixture;
  const id = 'refused-picture';
  await saveChart(
    context,
    id,
    { ...monthlyRates(), sequence: springSequence() },
    { expectedRevision: null },
  );
  const before = await store.get(id);
  for (const [target, message] of [
    [{ stepId: 'zoom' }, 'Supply the chart id and revision from read_chart.'],
    [
      { revision: 1, stepId: 'missing' },
      'missing · id · No destination has this ID. · Choose intro or a step ID from this sequence.',
    ],
  ] as const) {
    const result = await client.callTool({
      name: 'render_chart',
      arguments: { id, format: 'svg', ...target },
    });
    expect({ isError: result.isError, content: result.content }).toEqual({
      isError: true,
      content: [{ type: 'text', text: message }],
    });
    expect(await store.get(id)).toEqual(before);
  }
});

test('render_chart refuses a saved page CSS color with the paint to replace', async () => {
  const { client, context, store } = fixture;
  const id = 'page-color';
  const branded = structuredClone(project);
  if ('type' in branded.spec) throw new Error('Expected chart');
  // A project file can carry a CSS variable that only a page stylesheet defines.
  branded.spec.theme = { ...branded.spec.theme, colors: { categorical: ['var(--brand)'] } };
  await saveChart(context, id, branded, { expectedRevision: null });
  const before = await store.get(id);
  for (const format of ['svg', 'png'] as const) {
    const result = await client.callTool({ name: 'render_chart', arguments: { id, format } });
    expect({ isError: result.isError, content: result.content }).toEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: 'Static rendering cannot resolve /theme/colors/categorical/0 ("var(--brand)"): a standalone file has no page CSS. Use a concrete color, a fallback such as var(--brand, #1b7fa3), or a theme role such as var(--oc-text).',
        },
      ],
    });
  }
  expect(await store.get(id)).toEqual(before);
  expect(fixture.records.filter(({ level }) => level === 'error')).toEqual([]);
});

test('failed playback labels a static base and blocks even an unaffected sequence step', async () => {
  const { client, context, store } = fixture;
  const id = 'missing-series';
  const sequence = springSequence();
  sequence.steps[1].spec = { transform: [{ filter: { field: 'Region', equal: 'Other' } }] };
  const project = { ...monthlyRates(), sequence };
  await saveChart(context, id, project, { expectedRevision: null });
  const before = await store.get(id);
  const base = await client.callTool({
    name: 'render_chart',
    arguments: { id, size: 'phone' },
  });
  expect({ isError: base.isError, content: base.content }).toEqual({
    isError: undefined,
    content: [
      { type: 'text', text: 'Playback blocked. Static images show the base chart only.' },
      (await expectedPNG(project, { width: 320, height: 487.75 }, { preset: 'phone' })).image,
    ],
  });
  const step = await client.callTool({
    name: 'render_chart',
    arguments: { id, revision: 1, format: 'svg', stepId: 'band' },
  });
  expect({ isError: step.isError, content: step.content }).toEqual({
    isError: true,
    content: [
      {
        type: 'text',
        text: 'Playback blocked. focus · steps[1].spec.transform[0].filter · The filter matches no visible series. · Choose a visible series from the base chart or remove the filter.',
      },
    ],
  });
  expect(await store.get(id)).toEqual(before);
});

test('the server measures tracked title text and tabular numbers with the requested face', () => {
  const measure = measureFor(project.spec, render.measure);
  const family = resolveTheme(project.spec.theme).fonts.family;
  const title = 'Visits to the Central branch';
  const headline = '"Schibsted Grotesk Variable", sans-serif';
  expect([
    measure(title, 26, 700, headline, undefined, -0.572),
    measure('1111', 13, 400, undefined, 'tabular-nums'),
  ]).toEqual([
    render.measure(title, 26, 700, headline, undefined, -0.572),
    render.measure('1111', 13, 400, family, 'tabular-nums'),
  ]);
});
