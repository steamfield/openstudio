// @vitest-environment node
/**
 * The themes section has no island: its three charts are static SVG made at
 * build time by running the real `theme.apply`. These tests read those SVGs
 * the way a reader's browser gets them and check each one is drawn in its
 * theme: the font stack, the background, and the five legend colors, in order.
 * The SVG is parsed in a happy-dom Window and read through its ARIA roles and
 * labels. Whether a render was laid out in its own face shows in where the
 * longest country name ends: the y labels are right-aligned at the edge of a
 * column as wide as that name measured. Each theme file must also pass core's
 * `parseTheme`, the check the editor's theme import runs.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createFontMeasure } from '@opendata-ai/openchart-vanilla/static-png';
import { Window } from 'happy-dom';
import { beforeAll, describe, expect, it } from 'vitest';
import { THEME_DEMOS } from '../../../landing/themes';
import { parseTheme } from '../../../lib/studio-export';
import { THEME_FACES } from './theme-fonts';
import { type ThemeRender, themeRenders } from './theme-renders';

const TITLE = 'France runs on nuclear, India on coal';

/** What a reader can see of one render: its font, background, title and legend colors. */
function drawn(render: ThemeRender) {
  const { document } = new Window();
  document.body.innerHTML = render.svg;
  const chart = document.querySelector('[role="img"]')?.closest('svg');
  const legend = chart?.querySelector('[role="group"][aria-label="Chart legend"]');
  return {
    name: render.name,
    font: chart?.getAttribute('font-family'),
    background: chart?.querySelector(':scope > rect')?.getAttribute('fill'),
    // A narrow render wraps the title over lines, one tspan each.
    hasTitle: [...(chart?.querySelectorAll('text') ?? [])]
      .map((text) => {
        const lines = [...text.querySelectorAll('tspan')].map((line) => line.textContent);
        return lines.length ? lines.join(' ') : text.textContent;
      })
      .includes(TITLE),
    // The renders draw no Source line.
    sourceLines: [...(chart?.querySelectorAll('text') ?? [])]
      .map((text) => text.textContent)
      .filter((text) => text.startsWith('Source')),
    legend: [...(legend?.querySelectorAll('[aria-label$=": visible"]') ?? [])].map((entry) => [
      entry.getAttribute('aria-label')?.replace(/: visible$/, ''),
      entry.querySelector('[fill]:not([fill="transparent"])')?.getAttribute('fill'),
    ]),
  };
}

const LONGEST_LABEL = 'United Kingdom';
/**
 * Each render's axis label size: Broadsheet sets 12px, and the two theme files set
 * none, so they take OpenChart's 13px default.
 */
const AXIS_SIZE: Record<string, number> = { broadsheet: 12, quarterly: 13, loud: 13 };
/** The engine's default axis label weight, which none of the themes change. */
const AXIS_WEIGHT = 400;

const require = createRequire(import.meta.url);

/** The face file the build measures each theme's text in, by theme id, and its weights. */
const FACE_FILES: Record<string, { file: string; weight: number | [number, number] }> = {
  broadsheet: {
    file: '@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2',
    weight: [200, 900],
  },
  quarterly: { file: '@fontsource/inter/files/inter-latin-400-normal.woff2', weight: AXIS_WEIGHT },
  loud: { file: '@fontsource/nunito/files/nunito-latin-400-normal.woff2', weight: AXIS_WEIGHT },
};

/** The width of LONGEST_LABEL in theme `id`'s face, read from the site's fontsource packages. */
function labelWidth(id: string): number {
  const face = FACE_FILES[id];
  const family = THEME_FACES[id];
  const size = AXIS_SIZE[id];
  if (!face || !family || !size) throw new Error(`No face is listed for the ${id} theme.`);
  const data = new Uint8Array(readFileSync(require.resolve(face.file)));
  const measure = createFontMeasure([{ family, weight: face.weight, data }]);
  return measure(LONGEST_LABEL, size, AXIS_WEIGHT, family, 'tabular-nums').width;
}

/** Where the longest y label's right-aligned end sits, less its measured `width`: the label column's fixed inset. */
function labelInset(render: ThemeRender, width: number): number {
  const { document } = new Window();
  document.body.innerHTML = render.svg;
  const label = [...document.querySelectorAll('[role="img"] text')].find(
    (text) => text.textContent === LONGEST_LABEL,
  );
  return Number(label?.getAttribute('x')) - width;
}

let renders: ThemeRender[];

beforeAll(async () => {
  renders = await themeRenders();
});

describe('the themes section', () => {
  it('draws the chart in Broadsheet, Quarterly and Loud, left to right, each in its own fonts and colors', () => {
    expect(renders.map(drawn)).toEqual([
      {
        name: 'Broadsheet',
        font: '"Source Serif 4", Georgia, serif',
        background: '#fffdf9',
        hasTitle: true,
        sourceLines: [],
        legend: [
          ['Coal', '#1c5d87'],
          ['Gas', '#bd3028'],
          ['Nuclear', '#3f9b7d'],
          ['Renewables', '#b58010'],
          ['Other', '#641f51'],
        ],
      },
      {
        name: 'Quarterly',
        font: 'Inter, "Helvetica Neue", Arial, sans-serif',
        background: '#ffffff',
        hasTitle: true,
        sourceLines: [],
        legend: [
          ['Coal', '#0b2e59'],
          ['Gas', '#2f6db5'],
          ['Nuclear', '#8db8e8'],
          ['Renewables', '#0f9488'],
          ['Other', '#9aa8b8'],
        ],
      },
      {
        name: 'Loud',
        font: 'Nunito, "Varela Round", "Arial Rounded MT Bold", ui-rounded, sans-serif',
        background: '#1e0b3a',
        hasTitle: true,
        sourceLines: [],
        legend: [
          ['Coal', '#ff3ec8'],
          ['Gas', '#ffe14d'],
          ['Nuclear', '#3dfc9a'],
          ['Renewables', '#29d8ff'],
          ['Other', '#b69cff'],
        ],
      },
    ]);
  });

  it('names each theme’s face first in its render, the face the page loads for it', () => {
    expect(
      renders.map((render) => [
        render.id,
        /font-family="(?:&quot;)?([^,&"]+)/.exec(render.svg)?.[1],
      ]),
    ).toEqual(renders.map((render) => [render.id, THEME_FACES[render.id]]));
  });

  it('lays each render out in its own face: Source Serif 4, Inter and Nunito', () => {
    const widths = renders.map((render) => labelWidth(render.id));
    // The three faces set the label at different widths, so a render measured in the wrong one
    // shows. Source Serif 4 at 12px and Nunito at 13px differ by about half a pixel.
    expect(new Set(widths.map((width) => width.toFixed(1))).size).toBe(3);
    const insets = renders.map((render, index) => labelInset(render, widths[index] ?? 0));
    expect(insets[0]).toBeCloseTo(insets[1] ?? Number.NaN, 3);
    expect(insets[2]).toBeCloseTo(insets[1] ?? Number.NaN, 3);
  });

  it('ships theme files the editor’s import accepts as they are', () => {
    const files = THEME_DEMOS.flatMap((demo) => (demo.kind === 'file' ? [demo.file] : []));
    expect(files.map((file) => parseTheme(structuredClone(file)))).toEqual(files);
  });

  it('gives every render its own XML ids, so three charts can share the page', () => {
    const ids = renders.flatMap((render) =>
      [...render.svg.matchAll(/[\s<]id="([^"]+)"/g)].map(([, id]) => id),
    );
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
