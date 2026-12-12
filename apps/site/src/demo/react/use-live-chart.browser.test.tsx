/** The real chart mount and settle lifecycle, with the reveal gate held closed until requested. */

import type { DataRow } from '@opendata-ai/openchart-core';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  demoContext,
  runOperation,
  type SupportedSpec,
  sampleProject,
  specFor,
} from '../../lib/studio-demo';
import { useLiveChart } from './use-live-chart';
import '../../styles/global.css';
import lateFaceUrl from '@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2?url';

const project = sampleProject('line');
const retitled = runOperation(
  project,
  { name: 'text.set', input: { key: 'title', text: 'Latest requested chart' } },
  demoContext('settle'),
);
if (!retitled.ok) throw new Error(retitled.message);
const FIRST = specFor(project);
const LATEST = specFor(retitled.project);
const LATEST_NAME =
  'Line chart showing Latest requested chart from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)';

/** Calls the public hook the way an island does, with controls for spec changes and a settle consumer. */
function ChartFixture() {
  const host = useRef<HTMLDivElement>(null);
  const [spec, setSpec] = useState<SupportedSpec | null>(FIRST);
  const [result, setResult] = useState('Not requested');
  const requests = useRef(0);
  const live = useLiveChart(host, spec, { label: 'settle fixture' });
  const wait = async () => {
    const request = ++requests.current;
    setResult(`Waiting for chart ${request}`);
    await live.settle();
    setResult(`Settled ${request}: ${host.current?.getAttribute('aria-label') ?? 'no chart'}`);
  };
  return (
    <section aria-label="Chart fixture" data-reveal>
      <div ref={host} style={{ width: 600 }} />
      <output aria-label="Draw state">{live.state}</output>
      <output aria-label="Settle result">{result}</output>
      <button type="button" onClick={wait}>
        Wait for chart
      </button>
      <button type="button" onClick={() => setSpec(LATEST)}>
        Retitle chart
      </button>
      <button type="button" onClick={() => setSpec(null)}>
        Remove chart
      </button>
    </section>
  );
}

/** The full observable result, including whether a real chart is present. */
function seen(screen: Locator) {
  return {
    draw: screen.getByRole('status', { name: 'Draw state' }).element().textContent,
    settle: screen.getByRole('status', { name: 'Settle result' }).element().textContent,
    charts: screen
      .getByRole('img')
      .elements()
      .map((chart) => chart.getAttribute('aria-label')),
  };
}

/** Pass the animation frame settle itself waits for, and the following React paint. */
async function afterSettleFrame() {
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

beforeEach(() => {
  document.documentElement.setAttribute('data-motion-ready', '');
});

afterEach(() => {
  document.documentElement.removeAttribute('data-motion-ready');
  vi.restoreAllMocks();
});

test('settle waits through the entrance for the latest spec, then returns for an already drawn chart', async () => {
  await render(<ChartFixture />);
  const screen = page.getByRole('region', { name: 'Chart fixture' });
  await userEvent.click(screen.getByRole('button', { name: 'Wait for chart' }));
  await afterSettleFrame();
  expect(seen(screen)).toEqual({ draw: 'waiting', settle: 'Waiting for chart 1', charts: [] });

  await userEvent.click(screen.getByRole('button', { name: 'Retitle chart' }));
  expect(seen(screen)).toEqual({ draw: 'waiting', settle: 'Waiting for chart 1', charts: [] });
  screen.element().setAttribute('data-revealed', '');
  await expect
    .element(screen.getByRole('status', { name: 'Settle result' }))
    .toHaveTextContent(`Settled 1: ${LATEST_NAME}`);
  expect(seen(screen)).toEqual({
    draw: 'drawn',
    settle: `Settled 1: ${LATEST_NAME}`,
    charts: [LATEST_NAME],
  });
  await userEvent.click(screen.getByRole('button', { name: 'Wait for chart' }));
  await expect
    .element(screen.getByRole('status', { name: 'Settle result' }))
    .toHaveTextContent(`Settled 2: ${LATEST_NAME}`);
  expect(seen(screen)).toEqual({
    draw: 'drawn',
    settle: `Settled 2: ${LATEST_NAME}`,
    charts: [LATEST_NAME],
  });
});

/** An interactive chart, as refine and annotate mount one: the reader picks parts on it. */
function SelectFixture() {
  const host = useRef<HTMLDivElement>(null);
  useLiveChart(host, LATEST, {
    label: 'select fixture',
    interaction: 'select',
    waitForEntrance: false,
  });
  return (
    <section aria-label="Select fixture">
      <div ref={host} style={{ width: 600 }} />
    </section>
  );
}

/** The page's accent in the theme it shows now. */
function pageAccent(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim();
}

/** The stroke of each selection outline OpenChart draws; its overlay has no role or name. */
function selectionStrokes(screen: Locator): (string | null)[] {
  return [...screen.element().querySelectorAll('.oc-selection-overlay rect')].map((outline) =>
    outline.getAttribute('stroke'),
  );
}

test('a theme toggle redraws the selection outline in the new accent and keeps the selection', async () => {
  document.documentElement.classList.add('light');
  onTestFinished(() => document.documentElement.classList.remove('light', 'dark'));
  await render(<SelectFixture />);
  const screen = page.getByRole('region', { name: 'Select fixture' });
  const light = pageAccent();
  await userEvent.click(screen.getByText('Latest requested chart'));
  await expect.poll(() => selectionStrokes(screen)).toEqual([light]);

  // What the theme toggle does.
  document.documentElement.classList.replace('light', 'dark');
  const dark = pageAccent();
  expect(dark).not.toBe(light);
  await expect.poll(() => selectionStrokes(screen)).toEqual([dark]);
  expect(
    screen
      .getByRole('img')
      .elements()
      .map((chart) => chart.getAttribute('aria-label')),
  ).toEqual([LATEST_NAME]);
});

test('removing a spec releases a pending settle before the entrance ends, and a null spec settles promptly', async () => {
  await render(<ChartFixture />);
  const screen = page.getByRole('region', { name: 'Chart fixture' });
  await userEvent.click(screen.getByRole('button', { name: 'Wait for chart' }));
  await afterSettleFrame();
  expect(seen(screen)).toEqual({ draw: 'waiting', settle: 'Waiting for chart 1', charts: [] });

  await userEvent.click(screen.getByRole('button', { name: 'Remove chart' }));
  await expect
    .element(screen.getByRole('status', { name: 'Settle result' }))
    .toHaveTextContent('Settled 1: no chart');
  expect(seen(screen)).toEqual({ draw: 'waiting', settle: 'Settled 1: no chart', charts: [] });
  await userEvent.click(screen.getByRole('button', { name: 'Wait for chart' }));
  await expect
    .element(screen.getByRole('status', { name: 'Settle result' }))
    .toHaveTextContent('Settled 2: no chart');
  expect(seen(screen)).toEqual({ draw: 'waiting', settle: 'Settled 2: no chart', charts: [] });
});

test('a failed first draw releases settle, and a later spec can draw and settle', async () => {
  const measurement = vi
    .spyOn(CanvasRenderingContext2D.prototype, 'measureText')
    .mockImplementation(() => {
      throw new Error('Chart text measurement is unavailable');
    });
  onTestFinished(() => measurement.mockRestore());
  await render(<ChartFixture />);
  const screen = page.getByRole('region', { name: 'Chart fixture' });
  await userEvent.click(screen.getByRole('button', { name: 'Wait for chart' }));
  await afterSettleFrame();
  expect(seen(screen)).toEqual({ draw: 'waiting', settle: 'Waiting for chart 1', charts: [] });

  screen.element().setAttribute('data-revealed', '');
  await expect
    .element(screen.getByRole('status', { name: 'Draw state' }))
    .toHaveTextContent('failed');
  await expect
    .element(screen.getByRole('status', { name: 'Settle result' }))
    .toHaveTextContent('Settled 1: no chart');
  expect(seen(screen)).toEqual({ draw: 'failed', settle: 'Settled 1: no chart', charts: [] });
  await userEvent.click(screen.getByRole('button', { name: 'Wait for chart' }));
  await expect
    .element(screen.getByRole('status', { name: 'Settle result' }))
    .toHaveTextContent('Settled 2: no chart');

  measurement.mockRestore();
  await userEvent.click(screen.getByRole('button', { name: 'Retitle chart' }));
  await userEvent.click(screen.getByRole('button', { name: 'Wait for chart' }));
  await expect
    .element(screen.getByRole('status', { name: 'Settle result' }))
    .toHaveTextContent(`Settled 3: ${LATEST_NAME}`);
  expect(seen(screen)).toEqual({
    draw: 'drawn',
    settle: `Settled 3: ${LATEST_NAME}`,
    charts: [LATEST_NAME],
  });
});

/** Faces the tests declare unloaded, as a stylesheet's @font-face does before any text uses them. */
const LATE_FAMILY = 'Late Face Test';
const UNUSED_FAMILY = 'Unused Face Test';

/** Declares `family` from a real font file, unloaded, and removes it after the test. */
function declareFace(family: string): FontFace {
  const face = new FontFace(family, `url(${lateFaceUrl})`, { weight: '200 900' });
  document.fonts.add(face);
  onTestFinished(() => {
    document.fonts.delete(face);
  });
  return face;
}

/** `spec` drawn in `family`. */
function inFamily<Spec extends SupportedSpec>(spec: Spec, family: string): Spec {
  const theme = 'theme' in spec ? spec.theme : undefined;
  return { ...spec, theme: { ...theme, fonts: { ...theme?.fonts, family: `"${family}", serif` } } };
}

/** The ranking sample without an entrance, so its first draw is already its settled one. */
const RANKING = {
  ...specFor(sampleProject('ranking')),
  animation: false,
} as SupportedSpec & { data: DataRow[] };
/**
 * The ranking with its values changed unevenly, so its bars move when it replaces the ranking, over
 * a 2 s update: long enough to sample the transition after a click's round trip on a slow host.
 */
const RERANKED = inFamily(
  {
    ...RANKING,
    animation: { enter: false, update: { duration: 2000 } },
    data: RANKING.data.map((row, index) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key,
          typeof value === 'number' ? value * ((index % 3) + 1) : value,
        ]),
      ),
    ),
  },
  LATE_FAMILY,
);

/** A read-only island that draws `first` at once and `next` when asked. */
function SpecFixture({
  name,
  first,
  next,
}: {
  name: string;
  first: SupportedSpec;
  next?: SupportedSpec;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [spec, setSpec] = useState(first);
  useLiveChart(host, spec, { label: name, waitForEntrance: false });
  return (
    <section aria-label={name}>
      <div ref={host} style={{ width: 600 }} />
      {next && (
        <button type="button" onClick={() => setSpec(next)}>
          Show next spec
        </button>
      )}
    </section>
  );
}

/** Every drawn text, mark and axis line with its geometry: what a transition and a face's metrics move. */
function drawnGeometry(screen: Locator) {
  return [...screen.element().querySelectorAll('svg text, svg path, svg rect, svg line')].map(
    (node) =>
      [
        node.tagName,
        node.textContent,
        ...['x', 'y', 'd', 'width', 'transform'].map((name) => node.getAttribute(name)),
      ].join('|'),
  );
}

/** Samples `screen` once a frame until it has held still for 30 frames, recording the face's status. */
async function framesUntilStill(screen: Locator, face: FontFace) {
  const frames: { geometry: string[]; face: FontFaceLoadStatus }[] = [];
  let still = 0;
  for (let frame = 0; frame < 600 && still < 30; frame++) {
    await new Promise(requestAnimationFrame);
    const geometry = drawnGeometry(screen);
    still = frames.at(-1)?.geometry.join() === geometry.join() ? still + 1 : 0;
    frames.push({ geometry, face: face.status });
  }
  return frames;
}

test('a spec whose face is still loading transitions once the face has loaded and ends measured in it', async () => {
  await render(<SpecFixture name="Updated chart" first={RANKING} next={RERANKED} />);
  const updated = page.getByRole('region', { name: 'Updated chart' });
  await expect.poll(() => drawnGeometry(updated).length).toBeGreaterThan(0);
  const before = drawnGeometry(updated);
  const face = declareFace(LATE_FAMILY);

  await userEvent.click(updated.getByRole('button', { name: 'Show next spec' }));
  const frames = await framesUntilStill(updated, face);
  const end = frames.at(-1)?.geometry;
  expect(face.status).toBe('loaded');

  await render(<SpecFixture name="Drawn after the face loaded" first={RERANKED} />);
  const fresh = page.getByRole('region', { name: 'Drawn after the face loaded' });
  await expect.poll(() => drawnGeometry(fresh).length).toBeGreaterThan(0);
  expect(end, 'The update must end measured in the loaded face.').toEqual(drawnGeometry(fresh));
  // The transition runs in the loaded face: frames after the load still move toward the end.
  const movingAfterLoad = frames.filter(
    ({ geometry, face: status }) =>
      status === 'loaded' && geometry.join() !== end?.join() && geometry.join() !== before.join(),
  );
  expect(movingAfterLoad.length, 'Frames mid-transition after the face loaded').toBeGreaterThan(1);
});

test('a chart loads none of the declared faces its spec does not draw in', async () => {
  const unused = declareFace(UNUSED_FAMILY);
  await render(<SpecFixture name="Chart in a loaded face" first={RANKING} />);
  const chart = page.getByRole('region', { name: 'Chart in a loaded face' });
  await expect.poll(() => drawnGeometry(chart).length).toBeGreaterThan(0);
  expect(unused.status).toBe('unloaded');
});

test('a table draws without waiting for its face, since its HTML text reflows by itself', async () => {
  const face = declareFace(LATE_FAMILY);
  const faceAtInsert: FontFaceLoadStatus[] = [];
  const inserts = new MutationObserver(() => {
    if (faceAtInsert.length === 0 && document.querySelector('[aria-label="Table"] [role="grid"]'))
      faceAtInsert.push(face.status);
  });
  inserts.observe(document.body, { childList: true, subtree: true });
  onTestFinished(() => inserts.disconnect());
  await render(
    <SpecFixture name="Table" first={inFamily(specFor(sampleProject('table')), LATE_FAMILY)} />,
  );
  const table = page.getByRole('region', { name: 'Table' });
  await expect.element(table.getByRole('grid')).toBeVisible();
  // Read as the grid went in: the renderer may have asked for the face already, but a hook that
  // waited for it would have drawn only once it had loaded.
  expect(faceAtInsert.map((status) => status === 'loaded')).toEqual([false]);
});
