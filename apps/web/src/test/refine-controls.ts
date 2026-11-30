/** Browser actions and assertions shared by Refine section contracts. */

import { chartOf } from '@openstudio/core/spec-kind';
import { expect } from 'vitest';
import { readDocument, type Studio } from './visualize-step';

/** Presses a visible segmented option and checks its selected state. @throws When the option is missing or does not become checked. */
export async function pressChoice(studio: Studio, name: string, option: string): Promise<void> {
  const group = studio.getByRole('radiogroup', { name, exact: true });
  await group.getByText(option, { exact: true }).click();
  await expect.element(group.getByRole('radio', { name: option, exact: true })).toBeChecked();
}

/** Checks the exact history label exposed by Undo. @throws When the label differs. */
export async function expectUndo(studio: Studio, label: string): Promise<void> {
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription(label);
}

/** Commits a named number field through the keyboard. @throws When the field cannot be edited. */
export async function typeNumber(studio: Studio, name: string, value: string): Promise<void> {
  await studio.getByRole('textbox', { name, exact: true }).fill(value);
  await studio.userEvent.keyboard('{Enter}');
}

/** Reads the authored chart through View JSON. @throws {Error} When the document is not a chart. */
export async function readChartDocument(studio: Studio) {
  const chart = chartOf(await readDocument(studio));
  if (!chart) throw new Error('Expected a chart document.');
  return chart;
}
