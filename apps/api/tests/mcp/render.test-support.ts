/** Bundled real fonts and OpenChart image expectations shared by MCP picture contracts. */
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
  const image: Extract<CallToolResult['content'][number], { type: 'image' }> = {
    type: 'image',
    mimeType: 'image/png',
    data: Buffer.from(bytes).toString('base64'),
  };
  return { image, height, scale };
}
