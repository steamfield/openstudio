import type { CallToolResult } from '@modelcontextprotocol/server';
import { type Chrome, resolveTheme } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import {
  createFontMeasure,
  renderStaticPNG,
  type StaticFont,
  StaticPNGError,
} from '@opendata-ai/openchart-vanilla/static-png';
import type { StudioProject } from '@openstudio/core/project';
import { type MeasureText, renderReport } from '@openstudio/core/render-report/report';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { tableOf } from '@openstudio/core/spec-kind';
import { verifyTableImage } from '@openstudio/core/table/static-image';
import type { RenderDeps } from './run';

function families(stack: string): string[] {
  return (stack.match(/"[^"]*"|'[^']*'|[^,]+/g) ?? []).map((name) =>
    name.trim().replace(/^["']|["']$/g, ''),
  );
}

/** The same supplied faces shape the report, SVG layout and PNG outlines. */
export function createRenderDeps(fonts: StaticFont[]): RenderDeps {
  const measure = createFontMeasure(fonts);
  return {
    measure,
    fallbackFonts(spec) {
      const theme = resolveTheme(spec.theme);
      const stacks = [
        theme.fonts.family,
        ...chromeParts.flatMap((part) => {
          const element = spec.chrome?.[part];
          if (!element || typeof element === 'boolean') return [];
          return [
            typeof element === 'object' && element.style?.fontFamily
              ? element.style.fontFamily
              : theme.chrome[part === 'brand' ? 'footer' : part]?.fontFamily,
          ];
        }),
      ];
      const missing = new Map<string, { wanted: string; drawn: string }>();
      for (const stack of stacks) {
        if (!stack) continue;
        const names = families(stack);
        const wanted = names[0];
        const face = fonts.find((font) => font.family.toLowerCase() === wanted?.toLowerCase());
        if (!wanted || face) continue;
        const drawn =
          names.flatMap((name) =>
            fonts.filter((font) => font.family.toLowerCase() === name.toLowerCase()),
          )[0] ?? fonts[0];
        missing.set(wanted.toLowerCase(), { wanted, drawn: drawn.family });
      }
      return [...missing.values()];
    },
    png: (spec, size, dark) => {
      assertViewport(size);
      const sized = viewportSpec(spec, size);
      const svg = drawSVG(sized, size, dark, measure);
      const bounds = /\bviewBox="0 0 ([\d.e+-]+) ([\d.e+-]+)"/.exec(svg);
      const width = Number(bounds?.[1]);
      if (!Number.isFinite(width) || width <= 0)
        throw new StaticPNGError('The chart has no positive, finite image width.');
      const height = Number(bounds?.[2]);
      if (!Number.isFinite(height) || height <= 0)
        throw new StaticPNGError('The chart has no positive, finite image height.');
      return renderStaticPNG(viewportSpec(spec, size), {
        width,
        height,
        scale: Math.min(2, 1568 / Math.max(width, height)),
        darkMode: dark ? 'force' : 'off',
        fonts,
      });
    },
    svg: (spec, size, dark) => drawSVG(viewportSpec(spec, size), size, dark, measure),
  };
}

export function measuredReport(project: StudioProject, render: RenderDeps | null) {
  const report = renderReport(
    project,
    reportSizes(project),
    render ? measureFor(project.spec, render.measure) : undefined,
  );
  if (render) report.fallbackFonts = render.fallbackFonts(project.spec);
  return report;
}

export async function pngResult(
  render: RenderDeps,
  spec: SupportedSpec,
  size: { width: number; height: number },
  dark: boolean,
): Promise<CallToolResult['content'][number]> {
  const bytes = await render.png(spec, size, dark);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 32768)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  return { type: 'image', mimeType: 'image/png', data: btoa(binary) };
}

/** OpenChart omits the family argument for body text; restore the authored stack. */
export function measureFor(spec: SupportedSpec, measure: MeasureText): MeasureText {
  const family = resolveTheme(spec.theme).fonts.family;
  return (text, size, weight, requested) => measure(text, size, weight, requested ?? family);
}

/** Pin the plot viewport while the output canvas includes any chrome growth. */
function viewportSpec(spec: SupportedSpec, size: { width: number; height: number }): SupportedSpec {
  const next = structuredClone(spec);
  return 'type' in next && next.type === 'table'
    ? { ...next, width: size.width }
    : { ...next, ...size, height: next.height ?? size.height };
}

function drawSVG(
  spec: SupportedSpec,
  size: { width: number; height: number },
  dark: boolean,
  measure: MeasureText,
): string {
  const svg = renderStaticSVG(spec, {
    ...size,
    darkMode: dark ? 'force' : 'off',
    measureText: measureFor(spec, measure),
  });
  const table = tableOf(spec);
  if (table) verifyTableImage(table, size.width, svg);
  return svg;
}

const chromeParts: Exclude<keyof Chrome, 'logo'>[] = [
  'eyebrow',
  'title',
  'subtitle',
  'source',
  'byline',
  'footer',
  'brand',
];

function assertViewport(size: { width: number; height: number }): void {
  const scale = Math.min(2, 1568 / Math.max(size.width, size.height));
  if (Math.round(size.width * scale) < 1 || Math.round(size.height * scale) < 1)
    throw new StaticPNGError(
      'Choose image dimensions that remain at least 1 px per side after scaling.',
    );
}
