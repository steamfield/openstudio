import { expect } from 'vitest';
import type { SupportedSpec } from '../editor/canvas/Preview';
import type { renderStudio } from './studio';

/** The rendered editor and its browser controls. */
export type Studio = Awaited<ReturnType<typeof renderStudio>>;

/** The visible visualization in the canvas. */
export function preview(studio: Studio) {
  return studio.getByRole('region', { name: 'Chart preview', exact: true });
}

/** The button that opens the named inspector section. */
export function sectionHead(studio: Studio, name: string | RegExp) {
  return studio
    .getByRole('tabpanel')
    .getByRole('heading')
    .getByRole('button', { name, exact: true });
}

/** Chooses an option from a named editor select. */
export async function select(studio: Studio, name: RegExp, option: string) {
  await studio.getByRole('button', { name }).click();
  const listbox = studio.getByRole('listbox');
  await listbox.getByRole('option', { name: option, exact: true }).click();
  await expect.element(listbox).not.toBeInTheDocument();
}

/** Navigates through the step links, waiting for the destination to be current. */
export async function goToStep(studio: Studio, step: 'Data' | 'Visualize' | 'Publish') {
  const link = studio.getByRole('navigation', { name: 'Steps', exact: true }).getByRole('link', {
    name: step === 'Publish' ? /^Publish(, \d+ checks?)?$/ : step,
    exact: true,
  });
  if (link.query()?.getAttribute('aria-current') !== 'step') await link.click();
  await expect.element(link).toHaveAttribute('aria-current', 'step');
}

/** Open the separate samples disclosure if needed and start a sample without waiting for its save. */
export async function pressSample(studio: Studio, name: string) {
  const header = studio.getByRole('button', { name: 'Open a separate sample', exact: true });
  if ((await header.findElement()).getAttribute('aria-expanded') === 'false') await header.click();
  await studio.getByRole('button', { name, exact: true }).click();
}

/**
 * Presses the sample `name` in Data and waits until the editor shows it, as an author waits to see
 * the new chart before moving on. The sample opens only once it is saved as a new chart, and a step
 * link pressed before then keeps the open chart (the product does not move an author who has moved
 * on), so on a busy host a press that does not wait lands on the old chart.
 */
export async function openSample(studio: Studio, name: string) {
  const before = window.location.hash;
  await pressSample(studio, name);
  await expect.poll(() => window.location.hash).not.toBe(before);
  const [, , chart] = window.location.hash.split('/');
  await expect
    .element(
      studio
        .getByRole('navigation', { name: 'Steps', exact: true })
        .getByRole('link', { name: 'Data', exact: true }),
    )
    .toHaveAttribute('href', `#/chart/${chart}/data`);
}

/** Opens a sample the same way an author does and returns to Visualize. */
export async function chooseSample(studio: Studio, name: string) {
  await goToStep(studio, 'Data');
  await openSample(studio, name);
  await goToStep(studio, 'Visualize');
}

/** Reads the authored spec from the document menu's visible JSON editor. */
export async function readDocument(studio: Studio): Promise<SupportedSpec> {
  await studio
    .getByRole('banner')
    .getByRole('button', { name: /, document menu$/ })
    .click();
  await studio.getByRole('button', { name: 'View JSON', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  const field = await dialog.getByRole('textbox', { name: 'JSON spec', exact: true }).findElement();
  if (!(field instanceof HTMLTextAreaElement)) throw new Error('Expected a JSON text area');
  const spec = JSON.parse(field.value) as SupportedSpec;
  // Escape closes the dialog from the keyboard without a click's actionability checks (about
  // 45 ms each); the wait below still proves the dialog went.
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(dialog).not.toBeInTheDocument();
  return spec;
}

/** The geography picker opened by the Choropleth map tile. */
export function geographyPicker(studio: Studio) {
  return studio.getByRole('dialog', { name: 'Choose a geography for the map', exact: true });
}
