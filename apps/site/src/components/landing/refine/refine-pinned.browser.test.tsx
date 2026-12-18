/**
 * The pinned refine fields in Chromium: the pin previews each keystroke and the touch keyboard.
 * Real operations and the real chart drawn through `mountVisualization`; shared fixtures are in refine.test-support.tsx.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  COARSE_POINTER_QUERY,
  LIVE_UNAVAILABLE_TEXT,
  PINNED_KEYBOARD_SETTLE_MS,
} from '../../../demo';
import {
  browserMatches,
  holdClock,
  pinnedChart,
  pinnedDrawing,
  region,
} from '../../../demo/test/landing-demo';
import { REFINE_AXIS_TITLE, REFINE_TITLE } from '../../../landing/refine';
import { chartSvg } from '../../../test/chart-svg';
import { pinnedIsland } from '../pinned-island.test-support';
import { END_PANEL, Island, panelOf, scrollPanel } from './refine.test-support';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the pinned refine fields', () => {
  it('previews each title keystroke in the pin and Undo restores the title', async () => {
    const island = await pinnedIsland(Island);
    const titleTarget = island.getByRole('button', { name: 'Select the title', exact: true });
    titleTarget.element().focus();
    await userEvent.keyboard('{Enter}');
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    const title = island.getByRole('textbox', { name: 'Title', exact: true });
    await userEvent.fill(title, 'Energy');
    await expect.element(pinnedDrawing().getByText('Energy', { exact: true })).toBeVisible();
    await userEvent.keyboard('X');
    await expect.element(pinnedDrawing().getByText('EnergyX', { exact: true })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await island.getByRole('button', { name: 'Undo: Set the title to “EnergyX”' }).click();
    await expect
      .element(pinnedDrawing().getByText('Renewables reached 14% of the mix in…', { exact: true }))
      .toBeVisible();
    expect(panelOf(island)).toEqual({
      ...END_PANEL,
      heading: 'Title',
      fields: [`Title: ${REFINE_TITLE}`],
    });
  });

  it('previews each axis title keystroke in the pin and Undo restores the axis title', async () => {
    const island = await pinnedIsland(Island);
    island.getByRole('button', { name: 'Select the vertical axis' }).element().focus();
    await userEvent.keyboard('{Enter}');
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    const axis = island.getByRole('textbox', { name: 'Y axis title' });
    await userEvent.fill(axis, 'World');
    await expect.element(pinnedDrawing().getByText('World', { exact: true })).toBeVisible();
    await userEvent.keyboard('X');
    await expect.element(pinnedDrawing().getByText('WorldX', { exact: true })).toBeVisible();
    const drawing = pinnedDrawing();
    const legend = pinnedChart().getByRole('group', { name: 'Chart legend', includeHidden: true });
    const series = ['Oil', 'Natural Gas', 'Coal', 'Renewables', 'Nuclear'];
    const axisTop = drawing
      .getByText('WorldX', { exact: true })
      .element()
      .getBoundingClientRect().top;
    const aboveAxis = series.filter(
      (name) =>
        legend.getByText(name, { exact: true }).element().getBoundingClientRect().bottom <= axisTop,
    );
    expect(aboveAxis).toEqual(series);
    const box = chartSvg(drawing.element()).getBoundingClientRect();
    const lastTick = drawing.getByText('2022', { exact: true }).element().getBoundingClientRect();
    expect(lastTick.right).toBeGreaterThan(box.right - 24);
    await userEvent.keyboard('{Enter}');
    await island
      .getByRole('button', { name: 'Undo: Set the vertical axis title to “WorldX”' })
      .click();
    await expect
      .element(pinnedDrawing().getByText(REFINE_AXIS_TITLE, { exact: true }))
      .toBeVisible();
    expect(panelOf(island)).toEqual(END_PANEL);
  });

  // How the pin follows a keyboard's height is the shared hook's, tested once in the desk landing;
  // this keeps refine's content in the pin at its own 200px floor, which keeps the axis title in.
  it('keeps the title, axis title and highlighted line drawn in a pin at its 200px keyboard floor', async () => {
    const island = await pinnedIsland(Island);
    island.getByRole('button', { name: 'Select the title', exact: true }).element().focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.fill(island.getByRole('textbox', { name: 'Title', exact: true }), 'Energy mix');
    await userEvent.keyboard('{Enter}');
    island.getByRole('button', { name: 'Select the vertical axis' }).element().focus();
    await userEvent.keyboard('{Enter}');
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    const axisField = island.getByRole('textbox', { name: 'Y axis title' });
    await userEvent.fill(axisField, REFINE_AXIS_TITLE);
    await userEvent.keyboard('{Enter}');
    await page.viewport(375, 320);
    scrollPanel(island, 200);
    await expect.element(pinnedChart()).toBeVisible();
    await expect
      .poll(() => chartSvg(pinnedDrawing().element()).getBoundingClientRect().height)
      .toBe(200);
    await expect.element(pinnedDrawing().getByText('Energy mix', { exact: true })).toBeVisible();
    await expect
      .element(pinnedDrawing().getByText(REFINE_AXIS_TITLE, { exact: true }))
      .toBeVisible();
    await expect
      .element(
        pinnedDrawing().getByLabelText('Renewables: line with 8 data points', { exact: true }),
      )
      .toBeInTheDocument();
    const drawing = chartSvg(pinnedDrawing().element()).getBoundingClientRect();
    const axis = pinnedDrawing()
      .getByText(REFINE_AXIS_TITLE, { exact: true })
      .element()
      .getBoundingClientRect();
    expect({ top: axis.top >= drawing.top, bottom: axis.bottom <= drawing.bottom }).toEqual({
      top: true,
      bottom: true,
    });
  });

  it('keeps the focused touch field inside a 375 by 320 visual viewport after keyboard settle', async () => {
    const session = cdp();
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    onTestFinished(async () => {
      await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    });
    const island = await pinnedIsland(Island);
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    const field = island.getByRole('textbox', { name: 'Y axis title' });
    holdClock();
    field.element().focus({ preventScroll: true });
    await page.viewport(375, 320);
    await new Promise(requestAnimationFrame);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS);
    await expect
      .poll(() => {
        const rect = field.element().getBoundingClientRect();
        const height = window.visualViewport?.height ?? window.innerHeight;
        return {
          topInside: rect.top >= 0,
          bottomInside: rect.bottom <= height,
          belowPin: rect.top >= pinnedChart().element().getBoundingClientRect().bottom,
          fieldHeight: rect.height,
        };
      })
      .toEqual({ topInside: true, bottomInside: true, belowPin: true, fieldHeight: 44 });
    await expect.element(field).toHaveFocus();
    expect(panelOf(island)).toEqual(END_PANEL);
  });

  it('overlays without moving fields, scrolling or enlarging the bar-to-panel gap', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const measurement = vi
      .spyOn(CanvasRenderingContext2D.prototype, 'measureText')
      .mockImplementation(() => {
        throw new Error('Chart text measurement is unavailable');
      });
    await render(
      <div style={{ paddingBlock: 1000 }}>
        <Island label="Overlay" />
      </div>,
    );
    const island = region('Overlay');
    await expect.element(island.getByText(LIVE_UNAVAILABLE_TEXT)).toBeInTheDocument();
    const field = island.getByRole('textbox', { name: 'Title', exact: true });
    // The Title field is the start state the player resets the docked island to once GSAP has
    // loaded; until then the island shows its end state, whose field is the axis title. The
    // failed chart can show its note before that, so wait for the player's start state itself.
    await expect.element(field).toBeInTheDocument();
    field.element().focus({ preventScroll: true });
    await userEvent.keyboard('X');
    const panel = island.getByRole('region', { name: 'Fields for the selected part' });
    const bar = island.getByRole('group', { name: 'Demo controls' });
    scrollPanel(island, 282);
    await expect.element(pinnedChart()).not.toBeInTheDocument();
    const gap = () =>
      panel.element().getBoundingClientRect().top - bar.element().getBoundingClientRect().bottom;
    const neverMountedGap = gap();
    const fieldGap = () =>
      field.element().getBoundingClientRect().top - panel.element().getBoundingClientRect().top;
    const neverMountedFieldGap = fieldGap();
    measurement.mockRestore();
    await userEvent.keyboard('Y{Enter}');
    await expect
      .element(island.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    (document.activeElement as HTMLElement).blur();
    const position = () => ({
      scroll: window.scrollY,
      height: island.element().getBoundingClientRect().height,
      controls: (['textbox', 'button'] as const).flatMap((role) =>
        panel
          .getByRole(role)
          .elements()
          .map((control) => ({
            name: control.getAttribute('aria-label') ?? control.textContent,
            top: control.getBoundingClientRect().top,
            left: control.getBoundingClientRect().left,
            height: control.getBoundingClientRect().height,
          })),
      ),
      gap: gap(),
    });
    scrollPanel(island, 282);
    await expect.element(pinnedChart()).not.toBeVisible();
    scrollPanel(island, 280);
    const before = position();
    await expect.element(pinnedChart()).toBeVisible();
    expect(position()).toEqual(before);
    expect(gap()).toBe(neverMountedGap);
    expect(fieldGap()).toBe(neverMountedFieldGap);
    scrollPanel(island, 282);
    const hidden = position();
    await expect.element(pinnedChart()).not.toBeVisible();
    expect(position()).toEqual(hidden);
    expect(gap()).toBe(neverMountedGap);
    expect(fieldGap()).toBe(neverMountedFieldGap);
  });
});
