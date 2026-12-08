import type { VizSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  barSpec,
  columnSpec,
  lineSpec,
  TALL_HEIGHT,
  tableSpec,
  tallBarSpec,
} from '../../../test/blog-figure-specs';
import { TABLE_CONTROLS_HEIGHT } from './figure-heights';
import {
  assertFigure,
  BlogFigureError,
  figureProject,
  idPrefixFor,
  ownHeight,
  stageHeights,
  stills,
  svgHeight,
} from './figure-stills';
import type { BlogFigure } from './figure-types';

const toggle: BlogFigure = {
  kind: 'toggle',
  groupLabel: 'Chart form',
  views: [
    { label: 'Lines', spec: lineSpec },
    { label: 'Bars', spec: barSpec },
  ],
  caption: 'The same data two ways.',
};

describe('assertFigure', () => {
  it('accepts a figure of each kind', () => {
    for (const figure of [
      toggle,
      { kind: 'vision', spec: columnSpec, caption: 'Six colors.' },
      { kind: 'width', spec: lineSpec, caption: 'At three widths.' },
      { kind: 'still', spec: barSpec, width: 640, caption: 'A bar.', alt: 'Six bars.' },
      { kind: 'embed-compare', spec: lineSpec, caption: 'Two embeds.' },
    ] satisfies BlogFigure[])
      expect(() => assertFigure(figure)).not.toThrow();
  });

  it.each<[string, BlogFigure, string]>([
    [
      'a toggle with one view',
      { ...toggle, kind: 'toggle', views: [{ label: 'Lines', spec: lineSpec }] },
      'The toggle figure "The same data two ways." needs at least two views.',
    ],
    [
      'a toggle whose views share a label',
      {
        kind: 'toggle',
        groupLabel: 'Chart form',
        caption: 'Same label.',
        views: [
          { label: 'Chart', spec: lineSpec },
          { label: 'Chart', spec: barSpec },
        ],
      },
      'The toggle figure "Same label." needs a distinct label on every view.',
    ],
    [
      'a still with no alt text',
      { kind: 'still', spec: barSpec, width: 640, caption: 'No alt.', alt: ' ' },
      'The still figure "No alt." needs alt text.',
    ],
    [
      'a still with no width',
      { kind: 'still', spec: barSpec, width: 0, caption: 'Flat.', alt: 'A bar.' },
      'The still figure "Flat." needs a positive width and height.',
    ],
    [
      'a figure with no caption',
      { kind: 'vision', spec: columnSpec, caption: '' },
      'A vision figure has no caption.',
    ],
  ])('refuses %s, naming the figure and the rule', (_, figure, message) => {
    expect(() => assertFigure(figure)).toThrow(new BlogFigureError(message));
  });
});

describe('stageHeights', () => {
  it('gives a chart the stage heights and a table at least its own', () => {
    expect(stageHeights([figureProject(barSpec)])).toEqual({ narrow: 360, wide: 440 });
    const withTable = stageHeights([figureProject(barSpec), figureProject(tableSpec)]);
    expect(withTable.wide).toBeGreaterThanOrEqual(440);
    expect(withTable.narrow).toBeGreaterThanOrEqual(360);
  });
});

it('reserves a table’s search box and pager on top of its drawn rows, which the static drawing leaves out', () => {
  const plain = stageHeights([figureProject(tableSpec)]).wide;
  const withSearch = { ...tableSpec, search: true } as VizSpec;
  const withBoth = { ...withSearch, pagination: { pageSize: 10 } } as VizSpec;
  expect(stageHeights([figureProject(withSearch)]).wide - plain).toBe(TABLE_CONTROLS_HEIGHT.search);
  expect(stageHeights([figureProject(withBoth)]).wide - plain).toBe(
    TABLE_CONTROLS_HEIGHT.search + TABLE_CONTROLS_HEIGHT.pagination,
  );
});

describe('a chart spec’s own height', () => {
  it('is honored: it sets the stage and the still, and a table or a spec without one has none', () => {
    const tall = figureProject(tallBarSpec);
    expect(ownHeight(tall)).toBe(TALL_HEIGHT);
    expect(ownHeight(figureProject(barSpec))).toBeUndefined();
    expect(ownHeight(figureProject(tableSpec))).toBeUndefined();
    expect(stageHeights([tall])).toEqual({ narrow: TALL_HEIGHT, wide: TALL_HEIGHT });
    // The stage holds the tallest view, so switching to a shorter one never moves the page.
    expect(stageHeights([figureProject(lineSpec), tall]).wide).toBe(TALL_HEIGHT);
    expect(stills(tall, 'x', stageHeights([tall])).map(({ svg }) => svgHeight(svg))).toEqual([
      TALL_HEIGHT,
      TALL_HEIGHT,
    ]);
  });
});

it('reads a drawing’s height from its viewBox', () => {
  expect(svgHeight('<svg viewBox="0 0 880 412.5" width="880">')).toBe(413);
  expect(() => svgHeight('<svg>')).toThrow(BlogFigureError);
});

it('names two figures’ SVG ids apart and the same figure the same way each build', () => {
  const other: BlogFigure = { ...toggle, caption: 'Another caption.' };
  expect(idPrefixFor(toggle)).toBe(idPrefixFor({ ...toggle }));
  expect(idPrefixFor(toggle)).not.toBe(idPrefixFor(other));
});
