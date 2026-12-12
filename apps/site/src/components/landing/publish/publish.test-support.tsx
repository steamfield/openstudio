/**
 * Shared fixtures for the publish frame's browser tests: the frame fixture and readers for its chart, widths and sliders.
 */

import { onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { PUBLISH_SAMPLE, publishCopy } from '../../../landing/publish';
import { sampleProject } from '../../../lib/studio-demo';
import { chartSvg } from '../../../test/chart-svg';
import { type FrameWidth, PublishFrame } from './PublishFrame';
import '../../../styles/global.css';
import './publish.css';

/** What Publish.astro passes: core's presets, with stand-in heights for the reserved space. */
export const WIDTHS: FrameWidth[] = [
  { id: 'phone', label: 'Phone', width: 320, height: 620 },
  { id: 'tablet', label: 'Tablet', width: 768, height: 520 },
  { id: 'desktop', label: 'Desktop', width: 1280, height: 560 },
];

export const PROJECT = sampleProject(PUBLISH_SAMPLE);

export const CHART_NAME = /Longer lives, persistent gaps/;

export const MAIN = 'Chart preview';

/** One publish frame, named `label`, with a stand-in static fallback. */
export function Frame({
  label = MAIN,
  project = PROJECT,
}: {
  label?: string;
  project?: typeof PROJECT;
}) {
  return (
    <PublishFrame
      project={project}
      widths={WIDTHS}
      groupLabel={publishCopy.widthGroup}
      frameLabel={label}
      resizeLabel={publishCopy.resizeLabel}
      customLabel={publishCopy.customLabel}
    >
      <svg role="img" aria-label="Static fallback" />
    </PublishFrame>
  );
}

/** The parts of the frame named `label`, found by role, name and text. */
export function frame(label = MAIN) {
  const region = page.getByRole('region', { name: label });
  return {
    region,
    pick: (width: string) =>
      region
        .getByRole('radiogroup', { name: publishCopy.widthGroup })
        .getByText(width, { exact: true }),
    radios: region.getByRole('radio'),
    edge: region.getByRole('slider', { name: publishCopy.resizeLabel }),
    readout: region.getByText(/px wide/),
    chart: region.getByRole('img', { name: CHART_NAME }),
    fallback: region.getByRole('img', { name: 'Static fallback' }),
  };
}

/** The width the live chart was laid out at, from its viewBox. */
export async function chartWidth(label = MAIN): Promise<number> {
  const viewBox = chartSvg(frame(label).chart.element()).getAttribute('viewBox') ?? '';
  return Number(viewBox.split(' ')[2]);
}

/** Checked state of Phone, Tablet and Desktop, in that order. */
export function checked(label = MAIN): boolean[] {
  return frame(label)
    .radios.elements()
    .map((radio) => (radio as HTMLInputElement).checked);
}

/** The frame's complete visible width state, including its effective zoom. */
export async function widthState(label = MAIN) {
  const { readout, chart, edge } = frame(label);
  const width = await chartWidth(label);
  const drawnWidth = chartSvg(chart.element()).getBoundingClientRect().width;
  return {
    readout: readout.element().textContent,
    checked: checked(label),
    width,
    drawnWidth,
    zoom: drawnWidth / width,
    edge: edge.query() ? edgeValues(label) : null,
  };
}

// The readout names the chart width; the border sits outside it.
export const PHONE_STATE = {
  readout: 'Phone, 320 px wide',
  checked: [true, false, false],
  width: 320,
  drawnWidth: 320,
  zoom: 1,
  edge: null,
};

/** The edge's slider values: its least, greatest and current width. */
export function edgeValues(label = MAIN) {
  const edge = frame(label).edge.element();
  return {
    min: Number(edge.getAttribute('aria-valuemin')),
    max: Number(edge.getAttribute('aria-valuemax')),
    now: Number(edge.getAttribute('aria-valuenow')),
  };
}

/** The readout now and every one the frame shows from now on, in order, without repeats. */
export function recordReadouts(label = MAIN): string[] {
  const shown = [frame(label).readout.element().textContent ?? ''];
  const observer = new MutationObserver(() => {
    const text = frame(label).readout.query()?.textContent ?? null;
    if (text !== null && shown.at(-1) !== text) shown.push(text);
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  onTestFinished(() => observer.disconnect());
  return shown;
}
