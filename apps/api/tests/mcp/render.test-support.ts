/** Bundled real fonts and OpenChart image expectations shared by MCP picture contracts. */
import { expect } from 'bun:test';
import { readFile } from 'node:fs/promises';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { renderStaticPNG, type StaticFont } from '@opendata-ai/openchart-vanilla/static-png';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '@openstudio/core/export-options';
import type { StudioProject } from '@openstudio/core/project';
import { FONT_FILES } from '@openstudio/fonts';
import { createRenderDeps } from '../../src/mcp/render';

export const fonts: StaticFont[] = await Promise.all(
  FONT_FILES.map(async (face) => ({
    ...face,
    data: await readFile(new URL(import.meta.resolve(`@openstudio/fonts/files/${face.file}`))),
  })),
);
export const render = createRenderDeps(fonts);

type Image = Extract<CallToolResult['content'][number], { type: 'image' }>;

export function pngDimensions(image: Image) {
  const bytes = Buffer.from(image.data, 'base64');
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

export async function expectedPNG(
  project: StudioProject,
  size: { width: number; height: number },
  {
    preset = 'chart',
    dark = false,
    fixed = false,
  }: {
    preset?: 'chart' | 'social' | 'phone';
    dark?: boolean;
    fixed?: boolean;
  } = {},
) {
  // Apply the preset before supplying a height. A host budget is not an authored height.
  const published = imageSpec(project.spec, { ...DEFAULT_IMAGE_OPTIONS, size: { preset } });
  // A table takes its size from the render options only.
  const table = 'type' in published && published.type === 'table';
  const spec = {
    ...published,
    ...(table ? {} : size),
    ...(fixed ? { chromeLayout: 'subtract' as const } : {}),
  };
  const svg = renderStaticSVG(structuredClone(spec), {
    ...size,
    darkMode: dark ? 'force' : 'off',
    measureText: (text, size, weight, family, ...options) =>
      render.measure(
        text,
        size,
        weight,
        family ?? resolveTheme(spec.theme).fonts.family,
        ...options,
      ),
  });
  const [, w, h] = /viewBox="0 0 ([^ ]+) ([^"]+)"/.exec(svg) ?? [];
  const width = Number(w),
    height = Number(h);
  const scale = Math.min(2, 1568 / Math.max(width, height));
  const bytes = await renderStaticPNG(spec, {
    width,
    height,
    scale,
    fonts,
    darkMode: dark ? 'force' : 'off',
  });
  const image: Image = {
    type: 'image',
    mimeType: 'image/png',
    data: Buffer.from(bytes).toString('base64'),
  };
  return { image, svg };
}
