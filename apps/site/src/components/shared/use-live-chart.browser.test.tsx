/** The real chart mount and settle lifecycle, with the reveal gate held closed until requested. */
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
