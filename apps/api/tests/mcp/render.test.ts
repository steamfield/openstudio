import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { renderStaticPNG, type StaticFont } from '@opendata-ai/openchart-vanilla/static-png';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '@openstudio/core/export-options';
import { newProject } from '@openstudio/core/project';
import { referencePatterns, revenueSpec } from '@openstudio/core/samples/patterns';
import { FONT_FILES } from '@openstudio/fonts';
import { saveChart } from '../../src/mcp/chart-target';
import { createRenderDeps } from '../../src/mcp/render';
import { mcpClient } from '../helpers/mcp-client';

const fonts: StaticFont[] = await Promise.all(
  FONT_FILES.map(async (face) => ({
    ...face,
    data: await readFile(new URL(import.meta.resolve(`@openstudio/fonts/files/${face.file}`))),
  })),
);
const render = createRenderDeps(fonts);
const fixture = await mcpClient({ era: 'modern', render });
afterAll(() => fixture.client.close());
const project = newProject({ ...structuredClone(revenueSpec), width: 600, height: 400 });
beforeAll(async () => {
  await saveChart(fixture.context, 'chart-1', project, { expectedRevision: null });
});

async function expectedPNG(
  size: { width: number; height: number },
  preset: 'chart' | 'social' | 'phone' = 'chart',
  dark = false,
  fixed = false,
) {
  const spec = imageSpec(
    { ...project.spec, ...size, ...(fixed ? { chromeLayout: 'subtract' } : {}) },
    { ...DEFAULT_IMAGE_OPTIONS, size: { preset } },
  );
  const svg = renderStaticSVG(spec, {
    ...size,
    darkMode: dark ? 'force' : 'off',
    measureText: (text, size, weight, family) =>
      render.measure(text, size, weight, family ?? resolveTheme(spec.theme).fonts.family),
  });
  const height = Number(/viewBox="0 0 [^ ]+ ([^"]+)"/.exec(svg)?.[1]);
  const scale = Math.min(2, 1568 / Math.max(size.width, height));
  const bytes = await renderStaticPNG(spec, {
    width: size.width,
    height,
    scale,
    fonts,
    darkMode: dark ? 'force' : 'off',
  });
  const image: Extract<CallToolResult['content'][number], { type: 'image' }> = {
    type: 'image',
    mimeType: 'image/png',
    data: Buffer.from(bytes).toString('base64'),
  };
  return { image, height, scale };
}

test.each([
  ['chart', undefined, { width: 600, height: 400 }],
  ['phone', 'phone', { width: 320, height: 400 }],
  ['social', 'social', { width: 1200, height: 630 }],
  ['custom', { width: 410, height: 290 }, { width: 410, height: 290 }],
] as const)('render_chart %s matches the published image bytes and scaled viewport', async (name, size, dimensions) => {
  const result = await fixture.client.callTool({
    name: 'render_chart',
    arguments: { id: 'chart-1', ...(size ? { size } : {}) },
  });
  const { image, height, scale } = await expectedPNG(
    dimensions,
    name === 'social' || name === 'phone' ? name : 'chart',
    false,
    name === 'custom',
  );
  expect({ content: result.content, isError: result.isError }).toEqual({
    content: [image],
    isError: undefined,
  });
  const bytes = Buffer.from(image.data, 'base64');
  expect([
    bytes.subarray(0, 8).toString('hex'),
    bytes.readUInt32BE(16),
    bytes.readUInt32BE(20),
  ]).toEqual([
    '89504e470d0a1a0a',
    Math.round(dimensions.width * scale),
    Math.round(height * scale),
  ]);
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
            measureText: (text, size, weight, family) =>
              render.measure(
                text,
                size,
                weight,
                family ?? resolveTheme(project.spec.theme).fonts.family,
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
  const { image: dark } = await expectedPNG({ width: 600, height: 400 }, 'chart', true);
  const { image: light } = await expectedPNG({ width: 600, height: 400 });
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
  const spec = imageSpec(
    'type' in project.spec && project.spec.type === 'table'
      ? { ...project.spec, width: 500 }
      : { ...project.spec, width: 500, height: 400, chromeLayout: 'subtract' },
    DEFAULT_IMAGE_OPTIONS,
  );
  const svg = renderStaticSVG(spec, {
    width: 500,
    height: 400,
    darkMode: 'off',
    measureText: (text, size, weight, family) =>
      render.measure(text, size, weight, family ?? resolveTheme(spec.theme).fonts.family),
  });
  const height = Number(/viewBox="0 0 [^ ]+ ([^"]+)"/.exec(svg)?.[1]);
  const bytes = await renderStaticPNG(spec, {
    width: 500,
    height,
    scale: Math.min(2, 1568 / Math.max(500, height)),
    fonts,
    darkMode: 'off',
  });
  expect({ content: result.content, isError: result.isError }).toEqual({
    content: [
      { type: 'image', mimeType: 'image/png', data: Buffer.from(bytes).toString('base64') },
    ],
    isError: undefined,
  });
});
