import { afterAll, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { renderStaticPNG, type StaticFont } from '@opendata-ai/openchart-vanilla/static-png';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { choroplethProject } from '@openstudio/core/test/fixtures/map-geographies';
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

async function expectedImage(
  spec: SupportedSpec,
  width: number,
  height: number,
): Promise<Extract<CallToolResult['content'][number], { type: 'image' }>> {
  const size = { width, height };
  const svg = renderStaticSVG(structuredClone(spec), {
    ...size,
    darkMode: 'off',
    measureText: (text, size, weight, family) =>
      render.measure(text, size, weight, family ?? resolveTheme(spec.theme).fonts.family),
  });
  const drawnHeight = Number(/viewBox="0 0 [^ ]+ ([^"]+)"/.exec(svg)?.[1]);
  const bytes = await renderStaticPNG(structuredClone(spec), {
    width,
    height: drawnHeight,
    scale: Math.min(2, 1568 / Math.max(width, drawnHeight)),
    fonts,
    darkMode: 'off',
  });
  return { type: 'image', mimeType: 'image/png', data: Buffer.from(bytes).toString('base64') };
}

function expectDimensions(content: CallToolResult['content'], width: number, height: number) {
  expect(
    content.map((block) =>
      block.type === 'image' ? { type: block.type, mimeType: block.mimeType } : block,
    ),
  ).toEqual([{ type: 'image', mimeType: 'image/png' }]);
  const picture = content[0];
  if (picture.type !== 'image') throw new Error('Expected a PNG picture');
  const bytes = Buffer.from(picture.data, 'base64');
  const scale = Math.min(2, 1568 / Math.max(width, height));
  expect([
    bytes.subarray(0, 8).toString('hex'),
    bytes.readUInt32BE(16),
    bytes.readUInt32BE(20),
  ]).toEqual(['89504e470d0a1a0a', Math.round(width * scale), Math.round(height * scale)]);
}

for (const [kind, original] of [
  ['chart', newProject({ ...revenueSpec, chromeLayout: 'subtract' })],
  ['map', choroplethProject()],
] as const) {
  for (const [name, size, width, height] of [
    ['default', undefined, 768, 600],
    ['Phone', 'phone', 320, 600],
    ['Social', 'social', 1200, 630],
  ] as const) {
    test(`MCP sets a saved ${kind} height and draws ${name} at ${width} by ${height}`, async () => {
      const id = `saved-${kind}-${size ?? 'default'}`;
      const base = { ...original.spec, chromeLayout: 'subtract' as const };
      await saveChart(fixture.context, id, { ...original, spec: base }, { expectedRevision: null });
      const changed = await fixture.client.callTool({
        name: 'change_chart',
        arguments: {
          id,
          operations: [{ name: 'layout.setHeight', input: { height: 600 } }],
          ...(size ? { image: false } : {}),
        },
      });
      expect(changed.isError).toBeUndefined();
      if (size === undefined) {
        const picture = changed.content.at(-1);
        if (!picture) throw new Error('The write picture is missing');
        expectDimensions([picture], 768, 600);
      }
      const result = await fixture.client.callTool({
        name: 'render_chart',
        arguments: { id, ...(size ? { size } : {}) },
      });
      expect(result.isError).toBeUndefined();
      expectDimensions(result.content, width, height);
    });
  }

  for (const [name, size, width] of [
    ['default', undefined, 768],
    ['Phone', 'phone', 320],
  ] as const) {
    test(`MCP Auto ${kind} pictures stay byte identical at ${name} size`, async () => {
      const id = `auto-${kind}-${size ?? 'default'}`;
      await saveChart(fixture.context, id, original, { expectedRevision: null });
      const project = await fixture.context.boundaries.attachedCopy(original);
      const spec = structuredClone(project.spec);
      if (!('type' in spec) && size === 'phone') delete spec.chromeLayout;
      const result = await fixture.client.callTool({
        name: 'render_chart',
        arguments: { id, ...(size ? { size } : {}) },
      });
      expect({ content: result.content, isError: result.isError }).toEqual({
        content: [await expectedImage({ ...spec, width, height: 480 }, width, 480)],
        isError: undefined,
      });
    });
  }
}
