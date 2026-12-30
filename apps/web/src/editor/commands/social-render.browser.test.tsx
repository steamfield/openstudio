/**
 * Exact social PNGs drawn through the real mount and OpenChart: decoded pixel sizes for the
 * starter chart and a map in every built-in frame, placement margins on the theme background,
 * fractional densities, odd custom sizes, refusals for content the frame cannot show, fonts and
 * cancellation.
 */
import '@opendata-ai/openchart-core/styles.css';
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { UNATTACHED_EXPORT_REFUSAL } from '@openstudio/core/embed-document';
import { ProjectFormatError } from '@openstudio/core/errors';
import { withoutBundledGeometry } from '@openstudio/core/geography/reference';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import {
  resolveSocialSpec,
  type SocialLayout,
  socialBreakpoint,
} from '@openstudio/core/social-layout';
import {
  customSocialTarget,
  SOCIAL_TARGETS,
  type SocialTarget,
} from '@openstudio/core/social-sizes';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { bundledFaceUrl } from '@openstudio/mount/test/fonts';
import { expect, test } from 'vitest';
import type { ImageRender } from './image-export';
import { renderSocialImages, renderSocialPng } from './social-render';

const starter = referencePatterns.find(({ id }) => id === 'line')?.spec as ChartSpec;
const worldMap = referencePatterns.find(({ id }) => id === 'map')?.spec as SupportedSpec;
const LIGHT: ImageRender = { darkMode: 'off' };
const DARK: ImageRender = { darkMode: 'force' };
const WHITE = '255,255,255,255';
const NEAR_BLACK = '9,9,11,255';

const target = (slug: string) => {
  const found = SOCIAL_TARGETS.find(({ id }) => id === `builtin:${slug}`);
  if (!found) throw new Error(`No built-in ${slug}.`);
  return found;
};
const custom = (name: string, width: number, height: number) =>
  customSocialTarget('custom:00000000-0000-4000-8000-0000000000aa', name, width, height);

function render(
  spec: SupportedSpec,
  frame: SocialTarget,
  options: {
    look?: ImageRender;
    layout?: SocialLayout;
    signal?: AbortSignal;
    smallText?: (message: string) => void;
  } = {},
) {
  return renderSocialPng(
    spec,
    frame,
    options.look ?? LIGHT,
    options.signal ?? new AbortController().signal,
    options.layout,
    options.smallText,
  );
}

async function decoded(blob: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D context.');
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** Every distinct RGBA color inside the rectangle. */
function colorsIn(image: ImageData, x: number, y: number, width: number, height: number) {
  const colors = new Set<string>();
  for (let row = y; row < y + height; row++)
    for (let column = x; column < x + width; column++) {
      const at = (row * image.width + column) * 4;
      colors.add(Array.from(image.data.subarray(at, at + 4)).join(','));
    }
  return colors;
}

/** How many pixels of `inner` differ from `outer` at the offset. */
function differingPixels(outer: ImageData, inner: ImageData, left: number, top: number) {
  let differing = 0;
  for (let row = 0; row < inner.height; row++)
    for (let column = 0; column < inner.width; column++) {
      const from = (row * inner.width + column) * 4;
      const to = ((row + top) * outer.width + column + left) * 4;
      for (let channel = 0; channel < 4; channel++)
        if (inner.data[from + channel] !== outer.data[to + channel]) {
          differing++;
          break;
        }
    }
  return differing;
}

const withNote = (x: string): ChartSpec => ({
  ...starter,
  annotations: [{ type: 'text', id: 'peak', x, y: 638, text: 'Amazon peaks' }],
});
const legendAt = (spec: ChartSpec): ChartSpec => ({
  ...spec,
  endpointLabels: false,
  legend: { position: 'bottom' },
});

// Read the engine's actual SVG text. Wrapped lines can split a word across spans.
async function drawnText(source: SupportedSpec, frame: SocialTarget, layout?: SocialLayout) {
  const spec = layout ? resolveSocialSpec(source, layout) : source;
  const { svg } = await renderSocialImages(
    spec,
    frame,
    LIGHT,
    new AbortController().signal,
    { png: false, svg: true },
    layout,
  );
  if (!svg) throw new Error('Missing social SVG.');
  const drawing = new DOMParser().parseFromString(svg, 'image/svg+xml');
  return Array.from(drawing.getElementsByTagName('text'));
}

function expectLine(texts: Element[], line: string) {
  const glyphs = (value: string) => value.replace(/\s+/gu, '');
  expect(texts.map((text) => glyphs(text.textContent ?? ''))).toContain(glyphs(line));
}

function position(texts: Element[], label: string) {
  const text = texts.find((node) => node.textContent === label);
  if (!(text instanceof SVGTextElement)) throw new Error(`Missing ${label}`);
  const root = text.ownerSVGElement;
  if (!root) throw new Error('No drawing for note.');
  document.body.append(root);
  try {
    const { x, y } = text.getBBox();
    return { x, y };
  } finally {
    root.remove();
  }
}

const BUILT_IN_PIXELS = [
  ['Instagram portrait', 1080, 1350],
  ['Instagram square', 1080, 1080],
  ['Instagram story', 1080, 1920],
  ['LinkedIn landscape', 1200, 628],
  ['Reddit landscape', 1440, 1080],
  ['TikTok vertical', 720, 1280],
];

test('the starter chart renders every built-in size at its exact pixels with all its credits', async () => {
  const sizes = [];
  for (const frame of SOCIAL_TARGETS) {
    const drawn = await drawnText(starter, frame);
    expectLine(drawn, 'Amazon pulls away from its peers');
    expectLine(drawn, 'Annual revenue, 2019–2024 · $ billions');
    expectLine(drawn, 'Source: Company annual reports (SEC 10-K filings)');
    expectLine(drawn, 'Rounded example data; fiscal-year reporting periods differ.');
    const image = await decoded(await render(starter, frame));
    sizes.push([frame.name, image.width, image.height]);
  }
  expect(sizes).toEqual(BUILT_IN_PIXELS);
});

test('a world map renders every built-in size at its exact pixels with all its credits', async () => {
  const sizes = [];
  const notices: string[] = [];
  for (const frame of SOCIAL_TARGETS) {
    const drawn = await drawnText(worldMap, frame);
    expectLine(drawn, 'Economic output, per person');
    expectLine(drawn, 'GDP per capita · current US dollars · 2023');
    expectLine(drawn, 'Source: World Bank, GDP per capita (current US$)');
    const image = await decoded(
      await render(worldMap, frame, { smallText: (message) => notices.push(message) }),
    );
    sizes.push([frame.name, image.width, image.height]);
  }
  expect(sizes).toEqual(BUILT_IN_PIXELS);
  expect(notices).toEqual([
    'At 390 px wide, the subtitle in LinkedIn landscape reads at 7.3 px, below 10 px. Larger theme text sizes keep it readable on a phone.',
    'At 390 px wide, the legend in Reddit landscape reads at 9.7 px, below 10 px. Larger theme text sizes keep it readable on a phone.',
    'At 390 px wide, the legend in TikTok vertical reads at 9.7 px, below 10 px. Larger theme text sizes keep it readable on a phone.',
  ]);
});

test('a story places the portrait chart 285 pixels down, unscaled, on the dark theme background', async () => {
  const story = await decoded(await render(starter, target('instagram-story'), { look: DARK }));
  const portrait = await decoded(
    await render(starter, target('instagram-portrait'), { look: DARK }),
  );
  expect([story.width, story.height, portrait.width, portrait.height]).toEqual([
    1080, 1920, 1080, 1350,
  ]);
  expect(colorsIn(story, 0, 0, 1080, 285)).toEqual(new Set([NEAR_BLACK]));
  expect(colorsIn(story, 0, 1635, 1080, 285)).toEqual(new Set([NEAR_BLACK]));
  expect(differingPixels(story, portrait, 0, 285)).toBe(0);
});

test('TikTok keeps its right and lower margins on the light theme background', async () => {
  const image = await decoded(await render(starter, target('tiktok-vertical')));
  expect([image.width, image.height]).toEqual([720, 1280]);
  expect(colorsIn(image, 0, 0, 720, 192)).toEqual(new Set([WHITE]));
  expect(colorsIn(image, 648, 192, 72, 801)).toEqual(new Set([WHITE]));
  expect(colorsIn(image, 0, 993, 720, 287)).toEqual(new Set([WHITE]));
  expect(colorsIn(image, 0, 192, 648, 801).size).toBeGreaterThan(1);
});

test('LinkedIn at 1.5x fills its fractional last row with an opaque background', async () => {
  const image = await decoded(await render(starter, target('linkedin-landscape')));
  expect([image.width, image.height]).toEqual([1200, 628]);
  expect(colorsIn(image, 0, 627, 1200, 1)).toEqual(new Set([WHITE]));
  expect(colorsIn(image, 0, 0, 1200, 1)).toEqual(new Set([WHITE]));
});

test('odd custom sizes at the edges of the allowed range render at their exact pixels', async () => {
  const sizes = [];
  for (const [width, height] of [
    [321, 323],
    [320, 384],
    [777, 1333],
    [320, 2400],
    [2400, 2400],
  ]) {
    const image = await decoded(await render(starter, custom('Odd', width, height)));
    sizes.push([image.width, image.height]);
  }
  expect(sizes).toEqual([
    [321, 323],
    [320, 384],
    [777, 1333],
    [320, 2400],
    [2400, 2400],
  ]);
});

test('credits the frame has no room for are refused by size and line', async () => {
  const footer = 'Fiscal years differ between companies, so totals are approximate. '.repeat(6);
  const spec = { ...starter, chrome: { ...starter.chrome, footer } };
  await expect(render(spec, custom('Short card', 1080, 900))).rejects.toThrow(
    new ProjectFormatError(
      'Short card has no room for the subtitle. Choose a taller size or shorten it.',
    ),
  );
});

test('a credit its line cap cuts short is refused by size and line', async () => {
  const text = 'Fiscal years differ between companies, so totals are approximate. '.repeat(3);
  const spec = {
    ...starter,
    chrome: { ...starter.chrome, footer: { text, style: { maxLines: 1 } } },
  };
  await expect(render(spec, target('instagram-portrait'))).rejects.toThrow(
    new ProjectFormatError(
      'Instagram portrait cuts the footer short at its line limit. Shorten it or choose a wider size.',
    ),
  );
});

test('a capped credit that wraps within its line limit renders', async () => {
  // Drawn as two lines after the theme's display prefix.
  const text = 'Fiscal years differ between companies, so totals are approximate and rounded.';
  const spec: ChartSpec = {
    ...starter,
    theme: { ...starter.theme, chrome: { footer: { prefix: 'Note: ' } } },
    chrome: { ...starter.chrome, footer: { text, style: { maxLines: 2 } } },
  };
  expectLine(
    await drawnText(spec, target('instagram-portrait')),
    'Note: Fiscal years differ between companies, so totals are approximate and rounded.',
  );
  const image = await decoded(await render(spec, target('instagram-portrait')));
  expect([image.width, image.height]).toEqual([1080, 1350]);
});

test('key text under 10 pixels on a 390 pixel wide phone is reported with the image', async () => {
  const reported: string[] = [];
  const smallTicks = { ...starter, theme: { fonts: { sizes: { axisTick: 12 } } } };
  const blob = await render(smallTicks, target('tiktok-vertical'), {
    smallText: (message) => reported.push(message),
  });
  expect(reported).toEqual([
    'At 390 px wide, the axis labels in TikTok vertical read at 9.7 px, below 10 px. Larger theme text sizes keep them readable on a phone.',
  ]);
  const image = await decoded(blob);
  expect([image.width, image.height]).toEqual([720, 1280]);
});

test('small fine print does not count as small key text', async () => {
  // The starter's 11 px source and footer read at 9.9 px here; its ticks read at 10.8 px.
  const reported: string[] = [];
  await render(starter, target('instagram-portrait'), {
    smallText: (message) => reported.push(message),
  });
  expect(reported).toEqual([]);
});

test('a moved note and a placed legend that the frame shows render', async () => {
  const frame = target('instagram-portrait');
  const layout: SocialLayout = {
    target: frame,
    noteOffsets: [{ annotationId: 'peak', dx: -40, dy: -20 }],
    legendPosition: 'bottom',
  };
  const source = legendAt(withNote('2024-01-01'));
  // OpenChart clamps the last year's note inside the frame. Compare with the same offset
  // authored directly, then measure both axes on a second note clear of the edges.
  const authored = await drawnText(
    {
      ...source,
      annotations: [
        {
          type: 'text',
          id: 'peak',
          x: '2024-01-01',
          y: 638,
          text: 'Amazon peaks',
          offset: { dx: -40, dy: -20 },
        },
      ],
    },
    frame,
  );
  const moved = await drawnText(source, frame, layout);
  const names = ['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta'];
  expect(
    moved
      .map((text) => text.textContent)
      .filter((text) => names.includes(text ?? ''))
      .sort(),
  ).toEqual([...names].sort());
  expect(position(moved, 'Amazon peaks')).toEqual(position(authored, 'Amazon peaks'));
  const image = await decoded(await render(resolveSocialSpec(source, layout), frame, { layout }));
  expect([image.width, image.height]).toEqual([1080, 1350]);
});

test('the exported note moves by both saved offsets away from the frame edges', async () => {
  const frame = target('instagram-portrait');
  const source: ChartSpec = {
    ...starter,
    annotations: [{ id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Midpoint' }],
  };
  const at = (dx: number, dy: number) =>
    drawnText(source, frame, { target: frame, noteOffsets: [{ annotationId: 'peak', dx, dy }] });
  const before = position(await at(0, 0), 'Midpoint');
  const after = position(await at(-40, -20), 'Midpoint');
  expect(after.x - before.x).toBeCloseTo(-40);
  expect(after.y - before.y).toBeCloseTo(-20);
});

test('a moved note that wraps to fit the frame is not refused as cut off', async () => {
  const frame = target('instagram-portrait');
  const layout: SocialLayout = {
    target: frame,
    noteOffsets: [{ annotationId: 'peak', dx: 0, dy: 0 }],
  };
  const spec: ChartSpec = {
    ...starter,
    annotations: [
      {
        type: 'text',
        id: 'peak',
        x: '2024-01-01',
        y: 638,
        text: 'Amazon peaks well above all of its peers this year, with a very long note',
      },
    ],
  };
  expectLine(
    await drawnText(spec, frame, layout),
    'Amazon peaks well above all of its peers this year, with a very long note',
  );
  const image = await decoded(await render(resolveSocialSpec(spec, layout), frame, { layout }));
  expect([image.width, image.height]).toEqual([1080, 1350]);
});

const crowded: ChartSpec = {
  ...starter,
  annotations: Array.from({ length: 8 }, (_, index) => ({
    type: 'text' as const,
    id: `note-${index}`,
    // Pin the first callout inline while its crowded neighbours may become numbered notes.
    responsive: index !== 0,
    x: '2024-01-01',
    y: 600 + index * 5,
    text: `A long note number ${index} that crowds`,
  })),
};

test('a moved note the frame demotes to a numbered footnote is refused', async () => {
  const frame = target('instagram-portrait');
  const layout: SocialLayout = {
    target: frame,
    noteOffsets: [{ annotationId: 'note-1', dx: 0, dy: 0 }],
  };
  await expect(render(crowded, frame, { layout })).rejects.toThrow(
    new ProjectFormatError(
      'Instagram portrait turns the note “A long note number 1 that crowds” into a numbered footnote. Move it clear of the other notes or choose a larger size.',
    ),
  );
});

test('a moved note the frame keeps among demoted neighbours renders', async () => {
  const frame = target('instagram-portrait');
  const layout: SocialLayout = {
    target: frame,
    noteOffsets: [{ annotationId: 'note-0', dx: 0, dy: 0 }],
  };
  expectLine(await drawnText(crowded, frame, layout), 'A long note number 0 that crowds');
  const image = await decoded(await render(resolveSocialSpec(crowded, layout), frame, { layout }));
  expect([image.width, image.height]).toEqual([1080, 1350]);
});

test('a moved note the chart no longer has is refused', async () => {
  const frame = target('instagram-portrait');
  const layout: SocialLayout = {
    target: frame,
    noteOffsets: [{ annotationId: 'peak', dx: 4, dy: 4 }],
  };
  await expect(render(starter, frame, { layout })).rejects.toThrow(
    new ProjectFormatError('Instagram portrait moves a note the chart no longer has.'),
  );
});

test('a legend position the chart does not draw is refused', async () => {
  const frame = target('instagram-square');
  // The starter's endpoint labels suppress its legend, which still reports an empty one at the top.
  const layout: SocialLayout = { target: frame, legendPosition: 'top' };
  await expect(render(starter, frame, { layout })).rejects.toThrow(
    new ProjectFormatError('Instagram square cannot draw the legend at the top.'),
  );
});

test('a legend position kept while the legend is hidden globally is not checked', async () => {
  const frame = target('instagram-square');
  const layout: SocialLayout = { target: frame, legendPosition: 'bottom' };
  const hidden = { ...legendAt(starter), legend: { position: 'bottom' as const, show: false } };
  const image = await decoded(await render(hidden, frame, { layout }));
  expect([image.width, image.height]).toEqual([1080, 1080]);
});

test('a legend position kept while the legend is hidden at this size is not checked', async () => {
  const frame = target('instagram-square');
  const layout: SocialLayout = { target: frame, legendPosition: 'bottom' };
  const spec: ChartSpec = {
    ...legendAt(starter),
    overrides: { [socialBreakpoint(frame)]: { legend: { show: false } } },
  };
  const image = await decoded(await render(spec, frame, { layout }));
  expect([image.width, image.height]).toEqual([1080, 1080]);
});

test('adjustments saved for another size are refused', async () => {
  const layout: SocialLayout = { target: target('instagram-square'), legendPosition: 'bottom' };
  await expect(render(legendAt(starter), target('instagram-portrait'), { layout })).rejects.toThrow(
    new ProjectFormatError('These adjustments belong to Instagram square, not Instagram portrait.'),
  );
});

test('a map refuses size adjustments', async () => {
  const frame = target('instagram-portrait');
  const layout: SocialLayout = { target: frame, legendPosition: 'bottom' };
  await expect(render(worldMap, frame, { layout })).rejects.toThrow(
    new ProjectFormatError('Instagram portrait adjustments apply to charts only.'),
  );
});

test('a bundled map whose boundaries are not attached is refused', async () => {
  const unattached = withoutBundledGeometry(chartProject('choropleth')).spec;
  await expect(render(unattached, target('instagram-square'))).rejects.toThrow(
    new ProjectFormatError(UNATTACHED_EXPORT_REFUSAL),
  );
});

test('a table is refused', async () => {
  await expect(render(chartProject('table').spec, target('instagram-square'))).rejects.toThrow(
    new ProjectFormatError('Social sizes are for charts and maps only.'),
  );
});

test('cancelling mid-draw rejects with the reason and removes the off-screen drawing', async () => {
  const controller = new AbortController();
  const reason = new DOMException('Stopped by the test.', 'AbortError');
  const rendering = render(worldMap, target('instagram-story'), { signal: controller.signal });
  await expect
    .poll(() => document.querySelectorAll('.studio-chart[aria-hidden="true"]').length)
    .toBe(1);
  controller.abort(reason);
  await expect(rendering).rejects.toBe(reason);
  expect(document.querySelectorAll('.studio-chart[aria-hidden="true"]')).toHaveLength(0);
});

test('an uploaded theme font draws the raster and is released afterwards', async () => {
  const family = 'Social upload face';
  const spec: ChartSpec = {
    ...starter,
    theme: { ...starter.theme, fonts: { family: `"${family}", monospace` } },
  };
  const bytes = new Uint8Array(await (await fetch(bundledFaceUrl)).arrayBuffer());
  const fonts = [{ family, weight: '200 900', style: 'normal' as const, bytes }];
  const frame = target('instagram-square');
  const fallback = await decoded(await render(spec, frame));
  const uploaded = await decoded(await render(spec, frame, { look: { ...LIGHT, fonts } }));
  expect(differingPixels(uploaded, fallback, 0, 0)).toBeGreaterThan(1000);
  expect([...document.fonts].filter((face) => face.family.includes(family))).toEqual([]);
});
