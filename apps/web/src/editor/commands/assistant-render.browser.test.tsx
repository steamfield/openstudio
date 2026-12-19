/**
 * The assistant's drawings of the open chart, through the real store, operations, mount and
 * OpenChart: the ordinary image of a chart, table and map at the preview's width, a social size's
 * exact frame with its saved adjustments, the SVG's cleaning, and every refusal (bad input, a
 * table at a social size, a chart that changes, ownership lost, cancellation and the size limit).
 */
import '@opendata-ai/openchart-core/styles.css';
import { ProjectFormatError } from '@openstudio/core/errors';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import {
  moveNote,
  notedChart,
  PORTRAIT,
} from '@openstudio/core/operations/social-layout.test-support';
import type { StudioProject } from '@openstudio/core/project';
import { SOCIAL_TARGETS, type SocialTarget } from '@openstudio/core/social-sizes';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { loadGeography } from '@openstudio/geography/load';
import { bundledFaceUrl } from '@openstudio/mount/test/fonts';
import { expect, test } from 'vitest';
import { editorState } from '../../test/fixtures/editor-state-fixtures';
import { selectImageSource } from '../state/selectors';
import { type EditorState, editorReducer } from '../state/state';
import { type AssistantRenderFormat, renderAssistantChart } from './assistant-render';
import { readableSvg } from './assistant-svg';
import type { CommandDeps } from './commands';
import { createCommands } from './commands';
import type { ImageRender } from './image-export';

const LIGHT: ImageRender = { darkMode: 'off' };
const STORY = SOCIAL_TARGETS.find(({ id }) => id === 'builtin:instagram-story') as SocialTarget;
const OFF_SCREEN = '.studio-chart[aria-hidden="true"]';

/**
 * An open chart in a live editor store, on the Data step so nothing depends on Publish being
 * open. `draw` passes the store's current image source, as the assistant's host does.
 */
function openEditor(project: StudioProject, overrides: Partial<EditorState> = {}) {
  let state = editorState(project, { routeStep: 'data', ...overrides });
  const chart = new AbortController();
  const deps: CommandDeps = {
    getState: () => state,
    dispatch(action) {
      state = editorReducer(state, action);
    },
    navigate() {},
    chartExports: { urls: new Set(), signal: chart.signal },
  };
  const commands = createCommands(deps);
  return {
    deps,
    dispatch: deps.dispatch,
    edit(call: TypedOperationCall) {
      expect(commands.apply(call)).toBe(true);
    },
    closeChart: (reason: unknown) => chart.abort(reason),
    draw(
      target: SocialTarget | undefined,
      format: AssistantRenderFormat,
      { signal = new AbortController().signal, render = LIGHT } = {},
    ) {
      return renderAssistantChart(deps, target, format, signal, render, selectImageSource(state));
    },
  };
}

/** The project the editor holds once `csv` is pasted and a choropleth chosen on the US states. */
async function choropleth(csv: string): Promise<StudioProject> {
  const states = await loadGeography('us-states');
  const result = applyOperation(
    newChartFromText(csv),
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
    { now: () => 0, newId: () => 'id', geography: () => states },
  );
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

async function pngSize(base64: string | undefined) {
  if (base64 === undefined) throw new Error('No PNG was returned.');
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

function parsedSvg(svg: string | undefined): Document {
  if (svg === undefined) throw new Error('No SVG was returned.');
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(parsed.querySelector('parsererror')).toBeNull();
  return parsed;
}

function drawnText(svg: Document): string[] {
  return [...svg.querySelectorAll('text')].map((text) => text.textContent ?? '');
}

/** The uploaded face `family`, as a theme with an uploaded font hands it to the renderer. */
async function uploadedFont(family: string): Promise<ImageRender> {
  const bytes = new Uint8Array(await (await fetch(bundledFaceUrl)).arrayBuffer());
  return { darkMode: 'off', fonts: [{ family, weight: '200 900', style: 'normal', bytes }] };
}

test('a chart draws at the preview width as a PNG and SVG of the same size', async () => {
  const editor = openEditor(chartProject('line', { title: 'Jobs recover', refine: 0 }));
  editor.dispatch({ type: 'previewWidthChanged', width: 640 });
  const drawing = await editor.draw(undefined, 'both');
  expect(drawing.width).toBe(640);
  expect(await pngSize(drawing.pngBase64)).toEqual({
    width: drawing.width,
    height: drawing.height,
  });
  expect(drawing.pngBase64).toMatch(/^iVBORw0KGgo/);
  const svg = parsedSvg(drawing.svg);
  expect(['width', 'height'].map((name) => svg.documentElement.getAttribute(name))).toEqual([
    String(drawing.width),
    String(drawing.height),
  ]);
  expect(drawnText(svg)).toContain('Jobs recover');
  expect(document.querySelectorAll(OFF_SCREEN)).toHaveLength(0);
});

test('asking for SVG returns only markup and asking for PNG returns only the image', async () => {
  const editor = openEditor(chartProject('line', { refine: 0 }));
  const svgOnly = await editor.draw(undefined, 'svg');
  const pngOnly = await editor.draw(undefined, 'png');
  expect([svgOnly.pngBase64, typeof svgOnly.svg]).toEqual([undefined, 'string']);
  expect([typeof pngOnly.pngBase64, pngOnly.svg]).toEqual(['string', undefined]);
  expect([pngOnly.width, pngOnly.height]).toEqual([svgOnly.width, svgOnly.height]);
});

test('a table draws its rows at the preview width without embedding the theme font', async () => {
  const table = dataTable([
    { Country: 'Norway', Income: 82.5 },
    { Country: 'Chile', Income: 17.1 },
  ]);
  const editor = openEditor(
    chartProject('table', { title: 'Countries by income', table, refine: 0 }),
  );
  // The theme names the uploaded face, as a theme with an uploaded font does.
  const family = 'Assistant table face';
  const shown = selectImageSource(editor.deps.getState());
  const source = {
    ...shown,
    theme: { ...shown.theme, fonts: { family: `"${family}", monospace` } },
  };
  const signal = new AbortController().signal;
  const render = await uploadedFont(family);
  const drawing = await renderAssistantChart(
    editor.deps,
    undefined,
    'both',
    signal,
    render,
    source,
  );
  expect(await pngSize(drawing.pngBase64)).toEqual({
    width: drawing.width,
    height: drawing.height,
  });
  expect(drawing.svg).not.toMatch(/@font-face|base64/u);
  expect(drawnText(parsedSvg(drawing.svg))).toEqual([
    'Countries by income',
    'COUNTRY',
    'INCOME',
    'Norway',
    '82.50',
    'Chile',
    '17.10',
    'OpenChart',
  ]);
});

test('a map draws every region at the preview width with its colored states named', async () => {
  const editor = openEditor(await choropleth('State,Rate\nTexas,4.2\nOhio,3.1'));
  const drawing = await editor.draw(undefined, 'both');
  expect([drawing.width, drawing.height]).toEqual([768, 500]);
  expect(await pngSize(drawing.pngBase64)).toEqual({ width: 768, height: 500 });
  const regions = [...parsedSvg(drawing.svg).querySelectorAll('path[aria-label]')];
  expect(regions).toHaveLength(51);
  expect(
    regions
      .filter((region) => /^#[0-9a-f]{6}$/u.test(region.getAttribute('fill') ?? ''))
      .map((region) => region.getAttribute('aria-label'))
      .sort(),
  ).toEqual(['Ohio: 3.10', 'Texas: 4.20']);
});

test('author text that looks like markup stays text and the SVG keeps only what draws', async () => {
  const title = '<script>alert(1)</script>';
  const editor = openEditor(chartProject('line', { title, refine: 0 }));
  const svg = parsedSvg((await editor.draw(undefined, 'svg')).svg);
  expect(drawnText(svg)).toContain(title);
  expect(svg.querySelectorAll('script, foreignObject, metadata, title, desc, image')).toHaveLength(
    0,
  );
  const attributes = [...svg.querySelectorAll('*')].flatMap((element) =>
    [...element.attributes].map(({ name, value }) => ({ name, value })),
  );
  expect(attributes.filter(({ name }) => /^(on|data-|aria-(?!label$))|^role$/u.test(name))).toEqual(
    [],
  );
  expect(
    attributes.filter(({ name, value }) => /href$/u.test(name) && !value.startsWith('#')),
  ).toEqual([]);
});

test('a social size draws its exact frame on the theme background at the recipe inset', async () => {
  const editor = openEditor(chartProject('line', { title: 'Jobs recover', refine: 0 }));
  const drawing = await editor.draw(STORY, 'both', { render: { darkMode: 'force' } });
  expect([drawing.width, drawing.height]).toEqual([1080, 1920]);
  expect(await pngSize(drawing.pngBase64)).toEqual({ width: 1080, height: 1920 });
  const root = parsedSvg(drawing.svg).documentElement;
  const attributes = (element: Element, names: string[]) =>
    names.map((name) => element.getAttribute(name));
  expect(attributes(root, ['width', 'height', 'viewBox'])).toEqual([
    '1080',
    '1920',
    '0 0 1080 1920',
  ]);
  const [background, chart] = [...root.children];
  expect(attributes(background, ['width', 'height', 'fill'])).toEqual(['100%', '100%', '#09090b']);
  expect(attributes(chart, ['x', 'y', 'width', 'height', 'viewBox'])).toEqual([
    '0',
    '285',
    '1080',
    '1350',
    '0 0 432 540',
  ]);
  expect(drawnText(parsedSvg(drawing.svg))).toContain('Jobs recover');
});

test('a social size draws a note where its saved move puts it, and again after it moves', async () => {
  const editor = openEditor(notedChart());
  const notePosition = async () => {
    const svg = parsedSvg((await editor.draw(PORTRAIT, 'svg')).svg);
    const note = [...svg.querySelectorAll('.oc-annotation text')][0];
    return Number(note.getAttribute('x'));
  };
  const before = await notePosition();
  editor.edit(moveNote(PORTRAIT, 'note-1', -40, 0));
  const moved = await notePosition();
  editor.edit(moveNote(PORTRAIT, 'note-1', -80, 0));
  // The first move also re-anchors the note, so only a later move shifts it by exactly dx.
  expect([moved < before, (await notePosition()) - moved]).toEqual([true, -40]);
});

test('a drawing after an edit shows the edit', async () => {
  const editor = openEditor(chartProject('line', { title: 'Jobs recover', refine: 0 }));
  expect(drawnText(parsedSvg((await editor.draw(undefined, 'svg')).svg))).toContain('Jobs recover');
  editor.edit({ name: 'text.set', input: { key: 'title', text: 'Jobs stall' } });
  const after = drawnText(parsedSvg((await editor.draw(undefined, 'svg')).svg));
  expect([after.includes('Jobs stall'), after.includes('Jobs recover')]).toEqual([true, false]);
});

test('a table at a social size is refused', async () => {
  const editor = openEditor(chartProject('table', { refine: 0 }));
  await expect(editor.draw(PORTRAIT, 'png')).rejects.toEqual(
    new ProjectFormatError('Social sizes are for charts and maps only.'),
  );
});

test('a social size whose pixels differ from the catalog is refused', async () => {
  const editor = openEditor(chartProject('line', { refine: 0 }));
  await expect(editor.draw({ ...PORTRAIT, height: 1000 }, 'png')).rejects.toEqual(
    new ProjectFormatError('This social size has an invalid or unsupported definition.'),
  );
});

test('a format other than png, svg or both is refused', async () => {
  const editor = openEditor(chartProject('line', { refine: 0 }));
  await expect(editor.draw(undefined, 'jpg' as AssistantRenderFormat)).rejects.toEqual(
    new ProjectFormatError('Ask for png, svg or both.'),
  );
});

test('a chart without rows is refused', async () => {
  const editor = openEditor(chartProject('line', { refine: 0 }));
  const source = { ...selectImageSource(editor.deps.getState()), data: [] };
  await expect(
    renderAssistantChart(
      editor.deps,
      undefined,
      'png',
      new AbortController().signal,
      LIGHT,
      source,
    ),
  ).rejects.toEqual(new ProjectFormatError('Add data to the chart before drawing it.'));
});

test('an edit while drawing refuses the stale drawing', async () => {
  const editor = openEditor(chartProject('line', { refine: 0 }));
  const drawing = editor.draw(undefined, 'png');
  editor.edit({ name: 'text.set', input: { key: 'title', text: 'Changed mid-draw' } });
  await expect(drawing).rejects.toEqual(
    new ProjectFormatError('The chart changed while it was drawing. Draw it again.'),
  );
});

test('moving the preview year while drawing refuses the stale drawing', async () => {
  const editor = openEditor(chartProject('line', { refine: 0 }));
  const drawing = editor.draw(undefined, 'png');
  editor.dispatch({ type: 'previewYearChanged', year: '2020' });
  await expect(drawing).rejects.toEqual(
    new ProjectFormatError('The chart changed while it was drawing. Draw it again.'),
  );
});

test('changing steps while drawing does not refuse the drawing', async () => {
  const editor = openEditor(chartProject('line', { refine: 0 }));
  const drawing = editor.draw(undefined, 'png');
  editor.dispatch({ type: 'routeChanged', route: { name: 'publish' } });
  expect(editor.deps.getState().routeStep).toBe('publish');
  expect((await drawing).width).toBe(768);
});

test('losing the chart to another tab while drawing refuses the drawing', async () => {
  const editor = openEditor(chartProject('line', { refine: 0 }));
  const drawing = editor.draw(undefined, 'png');
  editor.dispatch({ type: 'chartLockLost' });
  await expect(drawing).rejects.toEqual(
    new ProjectFormatError('This tab no longer edits the chart, so it was not drawn.'),
  );
});

test('a viewer tab is refused before anything draws', async () => {
  const editor = openEditor(chartProject('line', { refine: 0 }), { access: 'viewer' });
  await expect(editor.draw(undefined, 'png')).rejects.toEqual(
    new ProjectFormatError('This tab no longer edits the chart, so it was not drawn.'),
  );
  expect(document.querySelectorAll(OFF_SCREEN)).toHaveLength(0);
});

test('cancelling mid-draw rejects with the reason and removes the off-screen drawing', async () => {
  const editor = openEditor(chartProject('line', { refine: 0 }));
  const controller = new AbortController();
  const reason = new DOMException('The reply stopped.', 'AbortError');
  const drawing = editor.draw(STORY, 'both', { signal: controller.signal });
  await expect.poll(() => document.querySelectorAll(OFF_SCREEN).length).toBe(1);
  controller.abort(reason);
  await expect(drawing).rejects.toBe(reason);
  expect(document.querySelectorAll(OFF_SCREEN)).toHaveLength(0);
});

test('closing the chart mid-draw rejects with its reason and removes the off-screen drawing', async () => {
  const editor = openEditor(chartProject('line', { refine: 0 }));
  const reason = new DOMException('The chart closed.', 'AbortError');
  const drawing = editor.draw(undefined, 'svg');
  await expect.poll(() => document.querySelectorAll(OFF_SCREEN).length).toBe(1);
  editor.closeChart(reason);
  await expect(drawing).rejects.toBe(reason);
  expect(document.querySelectorAll(OFF_SCREEN)).toHaveLength(0);
});

test('a drawing over 2 MiB is refused with what to ask for instead', async () => {
  const series = Array.from({ length: 30 }, (_, index) => `Series ${index + 1}`);
  const rows = Array.from({ length: 1500 }, (_, step) =>
    Object.fromEntries([
      ['Step', step],
      ...series.map((name, index) => [name, ((step * (index + 7)) % 97) + 0.123]),
    ]),
  );
  const table = dataTable(rows, { roles: { labels: ['Step'], values: series } });
  const editor = openEditor(chartProject('line', { table, refine: 0 }));
  await expect(editor.draw(undefined, 'svg')).rejects.toThrow(
    /^This drawing needs \d+\.\d MiB, more than the 2 MiB one render can return\. Ask for PNG or SVG alone, or a smaller size\.$/u,
  );
});

test('only local paint and filter references survive in SVG sent to the assistant', () => {
  const source =
    '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="20"><rect fill="url(https://outside.test/p)" filter="url(//outside.test/f)" stroke="url(#local)"/></svg>';
  expect(readableSvg(source, { width: 50, height: 20 })).toBe(
    '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="20"><rect stroke="url(#local)"/></svg>',
  );
});
