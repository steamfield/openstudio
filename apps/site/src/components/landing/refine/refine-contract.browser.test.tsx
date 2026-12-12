/**
 * The refine demo's shared contract, Highlight labels before hydration, smooth scroll through a selection, and the end-state Undo.
 * Real operations and the real chart drawn through `mountVisualization`; shared fixtures are in refine.test-support.tsx.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { renderToString } from 'react-dom/server';
import { beforeEach, expect, it, onTestFinished } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry } from '../../../demo';
import { describeDemo } from '../../../demo/test/describe-demo';
import {
  preferReducedMotion,
  recordFocusMoves,
  region,
  walkScript,
} from '../../../demo/test/landing-demo';
import { REFINE_SCRIPT } from '../../../landing/refine';
import { RefineDemo } from './RefineDemo';
import { RefineFields } from './RefineFields';
import { AXIS_LABEL, Island, lineChartName, panelOf } from './refine.test-support';
import { refineEnd } from './refine-states';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

/** The contract reads the same fields and drawing name in SSR and live output. */
function contractRead(island: Locator) {
  return {
    panel: panelOf(island),
    chart: island
      .getByRole('img', { name: /^Line chart showing/ })
      .element()
      .getAttribute('aria-label'),
  };
}

function contractServer() {
  const container = document.createElement('div');
  container.innerHTML = renderToString(<Island label="Contract server" />);
  document.body.append(container);
  try {
    return contractRead(region('Contract server'));
  } finally {
    container.remove();
  }
}

describeDemo(demoEntry('landing/refine'), {
  script: REFINE_SCRIPT,
  server: contractServer,
  act: async (step, root) => {
    const element = root.element();
    if (!(element instanceof HTMLElement)) throw new Error('Missing refine root');
    await walkScript(element, [step]);
    return true;
  },
  edited: (before) => ({
    ...before,
    panel: {
      heading: 'Title',
      fields: ['Title: Reader title'],
      pressed: [],
      undo: 'Undo: Set the title to “Reader title”',
    },
    chart: lineChartName('Reader title'),
  }),
  render: async () => {
    const rendered = await render(<Island label="Contract" />);
    const root = region('Contract');
    await expect.element(root.getByRole('img', { name: /^Line chart showing/ })).toBeVisible();
    // Before selection this panel has only keyboard proxies; wait for its first editable field.
    await expect.element(root.getByRole('textbox')).toBeVisible();
    return {
      root,
      read: () => contractRead(root),
      reset: async () => {
        const undo = root.getByRole('button', { name: /^(Undo:|Nothing to undo)/ });
        while (!undo.element().hasAttribute('disabled')) await undo.click();
      },
      edit: async () => {
        const title = root.getByRole('button', { name: 'Select the title', exact: true });
        title.element().focus();
        await userEvent.keyboard('{Enter}');
        await root.getByRole('textbox', { name: 'Title', exact: true }).fill('Reader title');
        await userEvent.keyboard('{Enter}');
      },
      unmount: rendered.unmount,
    };
  },
});

it.each([
  1280, 640,
])('Highlight stays labelled at %ipx with its fine-pointer control height', async (width) => {
  await page.viewport(width, 900);
  onTestFinished(() => page.viewport(1280, 900));
  preferReducedMotion();
  await render(
    <section aria-label="Highlight label">
      <RefineDemo />
    </section>,
  );
  const island = region('Highlight label');
  const target = island.getByRole('button', { name: 'Select Renewables', exact: true });
  await expect.element(target).toBeVisible();
  target.element().focus();
  await userEvent.keyboard('{Enter}');
  const panel = island.getByRole('region', { name: 'Fields for the selected part' });
  await expect.element(panel.getByText('Highlight', { exact: true })).toBeVisible();
  const check = panel.getByRole('checkbox', { name: 'Highlight Renewables' }).element();
  if (!(check instanceof HTMLInputElement) || !check.labels?.[0])
    throw new Error('Missing Highlight label');
  expect(check.labels[0].getBoundingClientRect().height).toBe(28);
});

it('Refine Highlight stays disabled before hydration', () => {
  const host = document.createElement('div');
  host.innerHTML = renderToString(
    <section aria-label="Refine server">
      <RefineFields
        project={refineEnd().history.project}
        selected={{ kind: 'series', name: 'Renewables' }}
        draft={null}
        refusal={null}
        disabled
        onDraft={() => {}}
        onCommit={() => {}}
        onHighlight={() => {}}
      />
    </section>,
  );
  document.body.append(host);
  try {
    const check = region('Refine server')
      .getByRole('checkbox', { name: 'Highlight Renewables' })
      .element();
    if (!(check instanceof HTMLInputElement)) throw new Error('Missing checkbox');
    expect({ disabled: check.disabled, checked: check.checked }).toEqual({
      disabled: true,
      checked: true,
    });
    check.click();
    expect({ disabled: check.disabled, checked: check.checked }).toEqual({
      disabled: true,
      checked: true,
    });
  } finally {
    host.remove();
  }
});

it('a reader smooth scroll continues to its destination through a demo selection', async () => {
  preferReducedMotion();
  await render(
    <div style={{ paddingBottom: 4000 }}>
      <Island label="Smooth scroll" />
    </div>,
  );
  const island = region('Smooth scroll');
  const target = island.getByRole('button', { name: 'Select Renewables', exact: true });
  await expect.element(target).toBeInTheDocument();
  window.scrollTo({ top: 0, behavior: 'instant' });
  onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const focus = recordFocusMoves();
  onTestFinished(focus.stop);
  window.scrollTo({ top: 1500, behavior: 'smooth' });
  await expect.poll(() => window.scrollY > 0 && window.scrollY < 1500).toBe(true);
  // Script presses are untrusted clicks, without a reader focus action.
  target.element().dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await expect
    .element(island.getByRole('checkbox', { name: 'Highlight Renewables' }))
    .toBeChecked();
  await expect
    .poll(() => ({ y: window.scrollY, focusMoves: focus.moves() }))
    .toEqual({ y: 1500, focusMoves: [] });
});

it('at 1280 the end-state Undo wraps its full label inside the button', async () => {
  await page.viewport(1280, 800);
  preferReducedMotion();
  await render(<Island label="Readable Undo" />);
  const undo = region('Readable Undo').getByRole('button', { name: AXIS_LABEL, exact: true });
  await expect.element(undo).toBeVisible();
  const button = undo.element();
  const range = document.createRange();
  range.selectNodeContents(button.firstElementChild ?? button);
  const lines = [...range.getClientRects()];
  const bounds = button.getBoundingClientRect();
  expect({
    label: button.textContent,
    wraps: lines.length > 1,
    fits: lines.every(
      (line) =>
        line.left >= bounds.left &&
        line.right <= bounds.right &&
        line.top >= bounds.top &&
        line.bottom <= bounds.bottom,
    ),
    noOverflow:
      button.scrollWidth <= button.clientWidth && button.scrollHeight <= button.clientHeight,
    minimumHeight: bounds.height >= 28,
  }).toEqual({ label: AXIS_LABEL, wraps: true, fits: true, noOverflow: true, minimumHeight: true });
});
