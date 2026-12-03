// @vitest-environment node
/**
 * The themes section has no island: its three charts are static SVG made at
 * build time by running the real `theme.apply`. These tests read those SVGs
 * the way a reader's browser gets them and check each one is drawn in its
 * theme: the font stack, the background, and the five legend colors, in order.
 * The SVG is parsed in a happy-dom Window and read through its ARIA roles and
 * labels.
 */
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

  it('gives every render its own XML ids, so three charts can share the page', () => {
    const ids = renders.flatMap((render) =>
      [...render.svg.matchAll(/[\s<]id="([^"]+)"/g)].map(([, id]) => id),
    );
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
