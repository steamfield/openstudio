/** Shared helpers for the library backup browser tests: project files, binary download capture, uploads and the font theme builder. */

import { expect, onTestFinished, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { SAMPLE_TITLE } from '../test/document-menu';
import type { renderStudio } from '../test/studio';

export type Studio = Awaited<ReturnType<typeof renderStudio>>;

export function jsonFile(name: string, contents: string): File {
  return new File([contents], name, { type: 'application/json' });
}

/** The harness creates a fresh chart id; read it through the chart's public library link. */
export async function sampleBackupName(studio: Studio): Promise<string> {
  const link = await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).findElement();
  const route = parseAppRoute(link.getAttribute('href') ?? '');
  if (route.name !== 'chart') throw new Error('The sample link does not name a chart.');
  return `amazon-pulls-away-from-its-peers-${route.id.slice(0, 8)}.studio.json`;
}

export function captureBinaryDownloads() {
  const files: { name: string; bytes: Promise<Uint8Array> }[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({
      name: this.download,
      bytes: fetch(this.href)
        .then((response) => response.arrayBuffer())
        .then((buffer) => new Uint8Array(buffer)),
    });
  });
  onTestFinished(() => {
    click.mockRestore();
  });
  return files;
}

export async function uploadProjects(studio: Studio, files: File[]) {
  const button = studio.getByRole('button', { name: 'Import projects', exact: true });
  await expect.element(button).toBeEnabled();
  const main = await studio.getByRole('navigation', { name: 'Library' }).findElement();
  const input = main.querySelector('input[type=file]');
  if (!input) throw new Error('Import projects is missing its file input.');
  const activate = vi.fn((event: Event) => event.preventDefault());
  input.addEventListener('click', activate, { once: true });
  await button.click();
  expect(activate).toHaveBeenCalledOnce();
  await studio.userEvent.upload(input, files);
}

/** Chooses `files` holding a ZIP and accepts the copies a library with content asks about. */
export async function importCopies(studio: Studio, files: File[]) {
  await uploadProjects(studio, files);
  await studio.getByRole('button', { name: 'Import copies', exact: true }).click();
}
