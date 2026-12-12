/**
 * The pinned annotate fields in Chromium: the pin previews each keystroke and highlight change, and the keyboard floor.
 * Real operations and the real chart drawn through `mountVisualization`; shared fixtures are in annotate.test-support.tsx.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { pinnedChart, pinnedDrawing } from '../../../demo/test/landing-demo';
import { NOTE_TEXT } from '../../../landing/annotate';
import { chartSvg } from '../../../test/chart-svg';
import { pinnedIsland } from '../pinned-island.test-support';
import {
  Island,
  liveChart,
  MOVE_LABEL,
  panelOf,
  scrollPanel,
  undoButton,
} from './annotate.test-support';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the pinned annotate fields', () => {
  it('previews each note keystroke in the pin and Undo restores the note', async () => {
    const island = await pinnedIsland(Island);
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    await expect.element(pinnedDrawing().getByText(NOTE_TEXT, { exact: true })).toBeVisible();
    const field = island.getByRole('textbox', { name: 'Text', exact: true });
    await userEvent.fill(field, 'Revenue');
    await expect.element(pinnedDrawing().getByText('Revenue', { exact: true })).toBeVisible();
    await userEvent.keyboard('X');
    await expect.element(pinnedDrawing().getByText('RevenueX', { exact: true })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await undoButton(island).click();
    await expect.element(pinnedDrawing().getByText(NOTE_TEXT, { exact: true })).toBeVisible();
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: MOVE_LABEL,
    });
  });

  it('redraws a highlight change in the pin and Undo restores the highlight', async () => {
    const island = await pinnedIsland(Island);
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    await expect.element(pinnedDrawing().getByText('Amazon', { exact: true })).toBeVisible();
    await island
      .getByRole('radiogroup', { name: 'Highlight' })
      .getByText('Apple', { exact: true })
      .click();
    await expect.element(pinnedDrawing().getByText('Apple', { exact: true })).toBeVisible();
    await expect
      .element(pinnedDrawing().getByText('Amazon', { exact: true }))
      .not.toBeInTheDocument();
    await island.getByRole('button', { name: 'Undo: Highlight Apple' }).click();
    await expect.element(pinnedDrawing().getByText('Amazon', { exact: true })).toBeVisible();
    await expect
      .element(pinnedDrawing().getByText('Apple', { exact: true }))
      .not.toBeInTheDocument();
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: MOVE_LABEL,
    });
  });

  it('removes the pin at 1280px and draws it again only after docking', async () => {
    const island = await pinnedIsland(Island);
    const phoneHeight = chartSvg(liveChart(island).element()).getBoundingClientRect().height;
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    await page.viewport(1280, 900);
    await expect.element(pinnedChart()).not.toBeInTheDocument();
    await expect.element(liveChart(island)).toBeInTheDocument();
    await page.viewport(375, 812);
    await expect
      .poll(() => chartSvg(liveChart(island).element()).getBoundingClientRect().height)
      .toBe(phoneHeight);
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: MOVE_LABEL,
    });
  });

  // How the pin follows a keyboard's height is the shared hook's, tested once in the desk landing;
  // this keeps annotate's content in the pin at its smallest, DemoFrame's default 120px floor.
  it('keeps the edited note and highlighted line drawn in a pin at the 120px keyboard floor', async () => {
    const island = await pinnedIsland(Island);
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    await page.viewport(375, 320);
    scrollPanel(island, -30);
    await expect.element(pinnedChart()).toBeVisible();
    await expect
      .poll(() => chartSvg(pinnedDrawing().element()).getBoundingClientRect().height)
      .toBe(120);
    const draft = 'Revenue at 320';
    const field = island.getByRole('textbox', { name: 'Text', exact: true });
    field.element().focus({ preventScroll: true });
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}');
    await userEvent.keyboard(draft);
    await expect.element(pinnedDrawing().getByText(draft, { exact: true })).toBeVisible();
    await expect
      .element(pinnedDrawing().getByLabelText('Amazon: line with 6 data points', { exact: true }))
      .toBeInTheDocument();
  });
});
