// @vitest-environment node
/**
 * The themes section has no island: its three charts are static SVG made at
 * build time by running the real `theme.apply`. These tests read those SVGs
 * the way a reader's browser gets them and check each one is drawn in its
 * theme: the font stack, the background, and the five legend colors, in order.
 * The SVG is parsed in a happy-dom Window and read through its ARIA roles and
 * labels. Whether a render was laid out in its own face shows in where the
 * longest country name ends: the y labels are right-aligned at the edge of a
 * column as wide as that name measured.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createFontMeasure } from '@opendata-ai/openchart-vanilla/static-png';
import { Window } from 'happy-dom';
import { beforeAll, describe, expect, it } from 'vitest';
import { type ThemeRender, themeRenders } from './theme-renders';

const TITLE = 'France runs on nuclear, India on coal';

/** What a reader can see of one render: its font, background, title and legend colors. */
function drawn(render: ThemeRender) {
  const { document } = new Window();
  document.body.innerHTML = render.svg;
  const chart = document.querySelector('svg[role="img"]');
  const legend = chart?.querySelector('[role="group"][aria-label="Chart legend"]');
  return {
    name: render.name,
    font: chart?.getAttribute('font-family'),
    background: chart?.querySelector(':scope > rect')?.getAttribute('fill'),
    hasTitle: [...(chart?.querySelectorAll('text') ?? [])].some(
      (text) => text.textContent === TITLE,
    ),
    legend: [...(legend?.querySelectorAll('[aria-label$=": visible"]') ?? [])].map((entry) => [
      entry.getAttribute('aria-label')?.replace(/: visible$/, ''),
      entry.querySelector('[fill]:not([fill="transparent"])')?.getAttribute('fill'),
    ]),
  };
}

const LONGEST_LABEL = 'United Kingdom';
/** The engine's default axis label size and weight, which none of the themes change. */
const AXIS_SIZE = 12;
const AXIS_WEIGHT = 400;

const require = createRequire(import.meta.url);

/** The width of LONGEST_LABEL in one regular face from the site's fontsource packages. */
function labelWidth(family: string, file: string): number {
  const data = new Uint8Array(readFileSync(require.resolve(file)));
  const measure = createFontMeasure([{ family, weight: AXIS_WEIGHT, data }]);
  return measure(LONGEST_LABEL, AXIS_SIZE, AXIS_WEIGHT).width;
}

/** Where the longest y label's right-aligned end sits, less its measured `width`: the label column's fixed inset. */
function labelInset(render: ThemeRender, width: number): number {
  const { document } = new Window();
  document.body.innerHTML = render.svg;
  const label = [...document.querySelectorAll('svg[role="img"] text')].find(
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
        legend: [
          ['Coal', '#3b7097'],
          ['Gas', '#ee493a'],
          ['Nuclear', '#97c2e2'],
          ['Renewables', '#efbb64'],
          ['Other', '#579a81'],
        ],
      },
      {
        name: 'Quarterly',
        font: 'Inter, "Helvetica Neue", Arial, sans-serif',
        background: '#ffffff',
        hasTitle: true,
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

  it('lays Loud out in Nunito, the face it names, the way Quarterly is laid out in Inter', () => {
    const [, quarterly, loud] = renders;
    if (!quarterly || !loud) throw new Error('Expected three renders.');
    const inter = labelWidth('Inter', '@fontsource/inter/files/inter-latin-400-normal.woff2');
    const nunito = labelWidth('Nunito', '@fontsource/nunito/files/nunito-latin-400-normal.woff2');
    expect(nunito).not.toBeCloseTo(inter, 0);
    expect(loud.svg).toContain('font-family="Nunito,');
    expect(labelInset(loud, nunito)).toBeCloseTo(labelInset(quarterly, inter), 3);
  });

  it('gives every render its own XML ids, so three charts can share the page', () => {
    const ids = renders.flatMap((render) =>
      [...render.svg.matchAll(/[\s<]id="([^"]+)"/g)].map(([, id]) => id),
    );
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
