import { expect, onTestFinished, vi } from 'vitest';
import type { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

/** The sample chart's name as shown in the document menu and the preview. */
export const SAMPLE_TITLE = 'Amazon pulls away from its peers';

/** Finds the document menu trigger even while the open popover hides the banner from assistive tech. */
export function documentTrigger(studio: Studio) {
  return studio.getByRole('banner', { includeHidden: true }).getByRole('button', {
    name: /, document menu$/,
    includeHidden: true,
  });
}

/** Opens the document menu and types a name, leaving the popover open. */
export async function typeDocumentName(studio: Studio, name: string) {
  await documentTrigger(studio).click();
  const menu = studio.getByRole('dialog');
  await menu.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  return menu;
}

/** Renames the document by typing a name and closing the popover with its trigger. */
export async function renameDocument(studio: Studio, name: string) {
  const menu = await typeDocumentName(studio, name);
  await documentTrigger(studio).click({ force: true });
  await expect.element(menu).not.toBeInTheDocument();
}

/** Captures the file handed to the browser's download link before it reaches disk. */
export function captureProjectDownload() {
  const files: { name: string; text: Promise<string> }[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, text: fetch(this.href).then((response) => response.text()) });
  });
  onTestFinished(() => {
    click.mockRestore();
  });
  return files;
}
