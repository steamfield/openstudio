/**
 * Shared fixtures for the refine demo's browser tests: the island, the Undo labels and readers for the chart and panel.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import type { Locator } from 'vitest/browser';
import { demoStills, legendForEndLabels } from '../../../demo';
import { scrollTopTo } from '../../../demo/test/landing-demo';
import {
  REFINE_AXIS_TITLE,
  REFINE_CHART_SIZES,
  REFINE_PHONE_HEIGHT,
} from '../../../landing/refine';
import { specFor, staticSvg } from '../../../lib/studio-demo';
import { compactSpec } from './compact-spec';
import { RefineDemo } from './RefineDemo';
import { refineEnd } from './refine-states';

export const SAMPLE_TITLE = 'Fossil fuels still dominate the mix';

export const AXIS_LABEL = `Undo: Set the vertical axis title to “${REFINE_AXIS_TITLE}”`;

/** What the panel shows at the script's end: the vertical axis and its retitle. */
export const END_PANEL = {
  heading: 'Vertical axis',
  fields: [`Y axis title: ${REFINE_AXIS_TITLE}`],
  pressed: [],
  undo: AXIS_LABEL,
};

/** The build-time still Refine.astro inlines, from the same end state and sizes. */
export const STILLS = demoStills(REFINE_CHART_SIZES.drawn).map(({ id, width, height }) => {
  const { project } = refineEnd().history;
  const phoneProject = {
    ...project,
    spec: legendForEndLabels(compactSpec(specFor(project), REFINE_PHONE_HEIGHT)),
  };
  return {
    id,
    svg: staticSvg(id === 'narrow' ? phoneProject : project, {
      width,
      height: id === 'narrow' ? REFINE_PHONE_HEIGHT : height,
      idPrefix: `refine-${id}`,
    }),
  };
});

/** The island with its real still, inside a named region, as the page places it. */
export function Island({ label }: { label: string }) {
  return (
    <section aria-label={label}>
      <RefineDemo>
        {STILLS.map(({ id, svg }) => (
          <div key={id} data-still={id} dangerouslySetInnerHTML={{ __html: svg }} />
        ))}
      </RefineDemo>
    </section>
  );
}

/** The live chart, named by OpenChart from its title. */
export function chartTitled(island: Locator, title: string): Locator {
  return island.getByRole('img', { name: new RegExp(`showing ${title}`) });
}

export function lineChartName(title: string): string {
  return `Line chart showing ${title} across 8 categories with 5 series (Oil, Natural Gas, Coal, Renewables, Nuclear) (40 data points)`;
}

/** What the fields panel shows: its heading, its fields' values, pressed options and the Undo line. */
export function panelOf(island: Locator) {
  const panel = island.getByRole('region', { name: 'Fields for the selected part' });
  return {
    heading: panel.getByRole('heading').elements()[0]?.textContent ?? null,
    fields: panel
      .getByRole('textbox')
      .elements()
      .map((input) => {
        const field = input as HTMLInputElement;
        return `${field.labels?.[0]?.textContent}: ${field.value}`;
      }),
    pressed: panel
      .getByRole('checkbox', { checked: true })
      .elements()
      .map((checkbox) =>
        checkbox instanceof HTMLInputElement ? checkbox.labels?.[0]?.textContent : null,
      ),
    undo: island.getByRole('button', { name: /^(Undo:|Nothing to undo)/ }).element().textContent,
  };
}

/** Positions the fields at the pin boundary without focusing or moving a control. */
export function scrollPanel(island: Locator, top = 240) {
  scrollTopTo(island.getByRole('region', { name: 'Fields for the selected part' }), top);
}
