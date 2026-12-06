import { within } from '@testing-library/dom';
import { renderToString } from 'react-dom/server';
import { beforeEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry } from '../../../demo';
import { describeDemo } from '../../../demo/test/describe-demo';
import { holdClock } from '../../../demo/test/landing-demo';
import { PUBLISH_SAMPLE, publishCopy, publishScript } from '../../../landing/publish';
import { initAnalytics } from '../../../lib/analytics';
import { fakeSdk } from '../../../lib/analytics.test-support';
import { sampleProject, staticSvg } from '../../../lib/studio-demo';
import { chartSvg } from '../../../test/chart-svg';
import { PublishFrame } from './PublishFrame';
import './publish.css';
import '../../../styles/global.css';

beforeEach(() => page.viewport(1440, 900));

const WIDTHS = [
  { id: 'phone', label: 'Phone', width: 320, height: 620 },
  { id: 'tablet', label: 'Tablet', width: 768, height: 520 },
  { id: 'desktop', label: 'Desktop', width: 1280, height: 560 },
];
const PROJECT = sampleProject(PUBLISH_SAMPLE);
const LABEL = 'Publish contract';
function Island() {
  return (
    <PublishFrame
      project={PROJECT}
      widths={WIDTHS}
      groupLabel={publishCopy.widthGroup}
      frameLabel={LABEL}
      resizeLabel={publishCopy.resizeLabel}
      customLabel={publishCopy.customLabel}
    >
      <div dangerouslySetInnerHTML={{ __html: staticSvg(PROJECT, { width: 1280 }) }} />
    </PublishFrame>
  );
}
function read(root: HTMLElement) {
  const query = within(root);
  const chart = query.getByRole('img', { name: /Longer lives, persistent gaps/ });
  return {
    title: chart.getAttribute('aria-label'),
    width: Number(chartSvg(chart).getAttribute('viewBox')?.split(' ')[2]),
    checked: query.getAllByRole<HTMLInputElement>('radio').map((radio) => radio.checked),
    readout: query.getByText(/px wide/).textContent,
  };
}
// measuredSvg/previewFrames read font files through Node. The build test checks the
// actual Publish.astro stills; this browser contract compares the live controls to Desktop.
function server() {
  const host = document.createElement('div');
  host.innerHTML = renderToString(<Island />);
  const chart = within(host).getAllByRole('img')[0];
  if (!chart) throw new Error('Missing publish still.');
  const width = Number(chartSvg(chart).getAttribute('viewBox')?.split(' ')[2]);
  const preset = WIDTHS.find((option) => option.width === width);
  return {
    title: chart.getAttribute('aria-label'),
    width,
    checked: WIDTHS.map((option) => option.width === width),
    readout: `${preset?.label}, ${width} px wide`,
  };
}

describeDemo(demoEntry('landing/publish'), {
  script: publishScript(true, 'Desktop'),
  // At this width the real run starts and ends on Desktop, including the edge position.
  roundTrip: true,
  server,
  edited: (before) => ({
    ...before,
    width: 768,
    checked: [false, true, false],
    readout: 'Tablet, 768 px wide',
  }),
  act: async (step, root) => {
    if (step.kind !== 'drag') return false;
    const edge = root.getByRole('slider', { name: publishCopy.resizeLabel });
    edge.element().focus();
    await userEvent.keyboard('{End}');
    return true;
  },
  render: async () => {
    const rendered = await render(<Island />);
    const root = page.getByRole('region', { name: LABEL, exact: true });
    await expect.element(root.getByRole('radio', { name: 'Desktop' })).toBeInTheDocument();
    await expect
      .element(root.getByRole('img', { name: /Longer lives, persistent gaps/ }))
      .toBeVisible();
    const element = root.element();
    if (!(element instanceof HTMLElement)) throw new TypeError('Expected the publish region.');
    return {
      root,
      read: () => read(element),
      reset: () =>
        root
          .getByRole('radiogroup', { name: publishCopy.widthGroup })
          .getByText('Desktop', { exact: true })
          .click(),
      edit: async () => {
        await root
          .getByRole('radiogroup', { name: publishCopy.widthGroup })
          .getByText('Tablet', { exact: true })
          .click();
        await expect.poll(() => read(element).width).toBe(768);
      },
      unmount: rendered.unmount,
    };
  },
});

it('reports publish play and pause with its registered analytics id', async () => {
  const sdk = fakeSdk();
  await initAnalytics({ key: 'phc_publish_test', site: 'openstudio' }, sdk.load);
  sdk.fireLoaded();
  sdk.calls.length = 0;
  holdClock();
  await render(<Island />);
  const pause = page
    .getByRole('region', { name: LABEL })
    .getByRole('button', { name: 'Pause demo' });
  await expect.element(pause).toBeVisible();
  await expect
    .element(
      page
        .getByRole('region', { name: LABEL })
        .getByRole('img', { name: 'Demo pointer', includeHidden: true }),
    )
    .toBeVisible();
  pause.element().focus();
  await userEvent.keyboard('{Enter}');
  expect(sdk.calls).toEqual(
    ['play', 'pause'].map((action) => [
      'capture',
      'demo_interacted',
      { demo: 'landing/publish', page: location.pathname, action },
    ]),
  );
});
