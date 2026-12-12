import type { StudioProject } from '@openstudio/core/project';
import { expect, onTestFinished, vi } from 'vitest';
import type { renderStudio } from './studio';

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

/**
 * Poll options for an image or embed download. Both render the chart off-screen first, which on a
 * busy machine passes expect.poll's 1 s default, so wait as long as the render's 10 s deadline.
 */
export const RENDERED_DOWNLOAD = { timeout: 10_000 };

/** Intercepts the browser boundary once, shared by the text and binary capture variants. */
function captureDownload<T>(read: (link: HTMLAnchorElement) => T): T[] {
  const files: T[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push(read(this));
  });
  onTestFinished(() => click.mockRestore());
  return files;
}

/** Captures the bytes handed to a browser download before it reaches disk. */
export function captureProjectDownloadBytes() {
  return captureDownload((link) => ({
    name: link.download,
    bytes: fetch(link.href).then(async (response) => new Uint8Array(await response.arrayBuffer())),
  }));
}

/** Captures the text file handed to the browser's download link before it reaches disk. */
export function captureProjectDownload() {
  return captureDownload((link) => ({
    name: link.download,
    text: fetch(link.href).then((response) => response.text()),
  }));
}

/** The complete project after changing only the document title. */
export function retitled(project: StudioProject, title: string): StudioProject {
  return { ...project, spec: { ...project.spec, chrome: { ...project.spec.chrome, title } } };
}

/** A named document menu trigger in the visible editor. */
export function documentMenu(studio: Studio, title: string) {
  return studio.getByRole('button', { name: `${title}, document menu`, exact: true });
}
