/** Reader and year-preview browser actions. */
import { expect, vi } from 'vitest';
import { SAMPLE_TITLE } from './document-menu';
import { preview, type Studio } from './visualize-step';

/** The reader’s observation details region. @throws Never. */
export function details(studio: Studio) {
  return studio.getByRole('region', { name: 'Observation details', exact: true });
}

/** The preview’s year picker. @throws Never. */
export function yearSelect(studio: Studio) {
  return studio.getByRole('button', { name: /Preview through year$/ });
}

/** Pins an observation through the chart’s keyboard reader. @throws {Error} When no observation can be pinned. */
export async function pinObservation(studio: Studio) {
  const pinned = details(studio).getByRole('heading', { name: 'Pinned evidence' });
  // The chart's keyboard reader carries the chart's alt text, as do the SVG and its title inside
  // it, so the reader is the first of them. Keys go to the frame that has focus and parallel test
  // files take it in turn, so the reader is focused in the same call that types, and the press
  // repeats until the evidence is pinned.
  const reader = preview(studio)
    .getByLabelText(`Line chart showing ${SAMPLE_TITLE}`, { exact: false })
    .first();
  await vi.waitFor(
    async () => {
      window.focus();
      await studio.userEvent.type(reader, '{ArrowRight}{Enter}');
      expect(pinned.query()).not.toBeNull();
    },
    { timeout: 10_000, interval: 200 },
  );
  await expect.element(pinned).toBeVisible();
}

/** Limits the preview to 2021. @throws {Error} When the year picker is unavailable. */
export async function choose2021(studio: Studio) {
  await yearSelect(studio).click();
  await studio.getByRole('listbox').getByRole('option', { name: '2021', exact: true }).click();
}

/** Undo in the canvas, excluding the assistant's reply controls. */
export function undoButton(studio: Studio) {
  return studio
    .getByRole('main', { name: 'Canvas' })
    .getByRole('button', { name: 'Undo', exact: true });
}

/** Clicks the middle of a straight, two-point line. Reduce motion first: until the line has drawn in, there is nothing there to click. */
export async function clickOnlyLine(studio: Studio) {
  const chart = preview(studio);
  const line = await chart.getByLabelText(/line with 2 data points/i).findElement();
  const bounds = line.getBoundingClientRect();
  const area = chart.element().getBoundingClientRect();
  await chart.click({
    position: {
      x: bounds.left + bounds.width / 2 - area.left,
      y: bounds.top + bounds.height / 2 - area.top,
    },
  });
}
