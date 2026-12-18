import type { CallToolResult } from '@modelcontextprotocol/server';
import { type Chrome, resolveTheme } from '@opendata-ai/openchart-core';
import { ExportRequestError } from '@opendata-ai/openchart-vanilla';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import {
  createFontMeasure,
  renderStaticPNG,
  type StaticFont,
  StaticPNGError,
} from '@opendata-ai/openchart-vanilla/static-png';
import { ProjectFormatError } from '@openstudio/core/errors';
import type { StudioProject } from '@openstudio/core/project';
import { type MeasureText, renderReport } from '@openstudio/core/render-report/report';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { svgBounds } from '@openstudio/core/render-report/svg-bounds';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { tableOf } from '@openstudio/core/spec-kind';
import { verifyTableImage } from '@openstudio/core/table/static-image';
import { hasRasterPixels, pngScale } from './picture-size';
import { exportProof } from './proof';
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
      const {
        bounds: { width, height },
      } = drawSVG(sized, size, dark, measure);
      assertViewport({ width, height });
      return renderStaticPNG(viewportSpec(spec, size), {
        width,
        height,
        scale: pngScale({ width, height }),
        darkMode: dark ? 'force' : 'off',
        fonts,
      });
    },
    svg: (spec, size, dark) => drawSVG(viewportSpec(spec, size), size, dark, measure),
  };
}

export function measuredReport(project: StudioProject, render: RenderDeps | null) {
  if (!render) return renderReport(project, reportSizes(project));
  const measure = measureFor(project.spec, render.measure);
  const report = renderReport(
    project,
    reportSizes(project),
    measure,
    exportProof(project, render, measure),
  );
  report.fallbackFonts = render.fallbackFonts(project.spec);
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
  // A table reads its width from the render options; v10 refuses width on a table spec.
  return 'type' in next && next.type === 'table'
    ? next
    : { ...next, ...size, height: next.height ?? size.height };
}

function drawSVG(
  spec: SupportedSpec,
  size: { width: number; height: number },
  dark: boolean,
  measure: MeasureText,
) {
  // Reports and PNG exports also pass through this SVG draw. Translate a
  // missing page color once, before any caller reports a file as available.
  let svg: string;
  try {
    svg = renderStaticSVG(spec, {
      ...size,
      darkMode: dark ? 'force' : 'off',
      measureText: measureFor(spec, measure),
    });
  } catch (error) {
    if (error instanceof ExportRequestError && error.code === 'UNRESOLVED_PAINT')
      throw new ProjectFormatError(error.message, { cause: error });
    throw error;
  }
  const table = tableOf(spec);
  const bounds = table ? verifyTableImage(table, size.width, svg) : svgBounds(svg);
  return { svg, bounds };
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
  if (!hasRasterPixels(size))
    throw new StaticPNGError(
      'Choose image dimensions that remain at least 1 px per side after scaling.',
    );
}
