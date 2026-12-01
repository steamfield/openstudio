import type { Locator } from 'vitest/browser';

/** The hidden file input paired with a theme chooser's labelled button. */
export async function themeFileInput(dialog: Locator, label: string): Promise<HTMLInputElement> {
  const button = await dialog.getByRole('button', { name: label, exact: true }).findElement();
  const input = button.parentElement?.querySelector('input[type=file]');
  if (!(input instanceof HTMLInputElement)) throw new Error(`Missing file input for ${label}.`);
  return input;
}
