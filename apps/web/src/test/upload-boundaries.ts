/**
 * Drives the upload dialog as an author does: opens it from the map tile's geography picker,
 * chooses a file through its Choose a file button or drops one on it, and reads its choices.
 */
import { type UploadFileName, uploadFile } from '@openstudio/geography/test/upload-files';
import { expect, vi } from 'vitest';
import { goToTab, importTable } from './data-step';
import type { Studio } from './visualize-step';

/** The upload dialog. */
export function uploadDialog(studio: Studio) {
  return studio.getByRole('dialog', { name: 'Upload boundaries', exact: true });
}

/** The geography picker for a choropleth. */
export function geographyPicker(studio: Studio) {
  return studio.getByRole('dialog', { name: 'Choose a geography for the map', exact: true });
}

/** Opens the upload dialog from the map tile named `tile` through its geography picker. */
export async function openUpload(studio: Studio, tile = 'Choropleth map') {
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('tabpanel')
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: tile, exact: true })
    .click();
  await studio.getByRole('dialog').getByRole('button', { name: 'Upload boundaries' }).click();
  await expect.element(uploadDialog(studio)).toBeVisible();
}

/** Pastes `csv`, opens the map tile's picker and presses its "Upload boundaries" row. */
export async function openUploadFor(studio: Studio, csv: string, tile = 'Choropleth map') {
  await importTable(studio, csv);
  await openUpload(studio, tile);
}

/** Chooses `file` through the dialog's chooser button, checking the button opens the input. */
export async function chooseFile(
  studio: Studio,
  file: File | UploadFileName,
  button = 'Choose a file',
) {
  const dialog = uploadDialog(studio);
  const input = (await dialog.findElement()).querySelector('input[type=file]');
  if (!input) throw new Error('The upload dialog is missing its file input.');
  const activate = vi.fn((event: Event) => event.preventDefault());
  input.addEventListener('click', activate, { once: true });
  await dialog.getByRole('button', { name: button, exact: true }).click();
  expect(activate).toHaveBeenCalledOnce();
  await studio.userEvent.upload(input, typeof file === 'string' ? uploadFile(file) : file);
}

/**
 * Drops `file` (a fixture's name, or a File built in the page) on the dialog's drop zone, over it
 * first as a drag does. The file stays in the page: `chooseFile` goes through `userEvent.upload`,
 * which sends the file's bytes through the browser command channel, slow for a multi-megabyte file.
 */
export async function dropFile(studio: Studio, file: File | UploadFileName) {
  const transfer = new DataTransfer();
  transfer.items.add(typeof file === 'string' ? uploadFile(file) : file);
  const target = await uploadDialog(studio)
    .getByText('Drop a boundary file', { exact: true })
    .findElement();
  for (const type of ['dragenter', 'dragover', 'drop'])
    target.dispatchEvent(
      new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }),
    );
}

/** A radio list in the dialog, by its label. */
export function choiceList(studio: Studio, label: 'Region names are in' | 'Boundaries to use') {
  return uploadDialog(studio).getByRole('radiogroup', { name: label, exact: true });
}

/** Each row of a radio list as "name | samples. status", with checked and disabled marks. */
export async function choiceRows(
  studio: Studio,
  label: 'Region names are in' | 'Boundaries to use',
): Promise<string[]> {
  const radios = choiceList(studio, label).getByRole('radio');
  await expect.element(radios.first()).toBeInTheDocument();
  return radios.elements().map((input) => {
    const radio = input as HTMLInputElement;
    const detail = radio.getAttribute('aria-describedby');
    const text = detail ? document.getElementById(detail)?.textContent : '';
    const marks = `${radio.checked ? ' (checked)' : ''}${radio.disabled ? ' (disabled)' : ''}`;
    return `${radio.getAttribute('aria-label')} | ${text}${marks}`;
  });
}

/** Presses "Use these boundaries" and waits for the dialog to close. */
export async function useBoundaries(studio: Studio) {
  await uploadDialog(studio)
    .getByRole('button', { name: 'Use these boundaries', exact: true })
    .click();
  await expect.element(uploadDialog(studio)).not.toBeInTheDocument();
}
