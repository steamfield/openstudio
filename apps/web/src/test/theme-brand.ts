import { expect } from 'vitest';
import { page } from 'vitest/browser';
import { RENDERED_DOWNLOAD } from './document-menu';
import type { renderStudio } from './studio';
import { themeFileInput } from './theme-import';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

/** A one-pixel PNG, including its real PNG signature and dimensions. */
export const PNG_LOGO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQEBAAAABkADEogkG3AAAAAElFTkSuQmCC';

/** Selects a logo through the chooser; Playwright's setInputFiles ignores accept. */
export async function uploadLogo(studio: Studio, src = PNG_LOGO, name = 'herald.png') {
  const settings = studio.getByRole('complementary', { name: 'Theme settings', exact: true });
  const input = await themeFileInput(settings, 'Choose logo');
  const blob = await (await fetch(src)).blob();
  await studio.userEvent.upload(input, new File([blob], name, { type: blob.type }));
}

/** The dropzone frame containing its visible title and inline refusal. */
export async function logoDropzone(studio: Studio) {
  const title = await studio
    .getByText('Drop a PNG or SVG logo here', { exact: true })
    .findElement();
  const frame = title.parentElement;
  if (!frame) throw new Error('Missing logo dropzone.');
  return page.elementLocator(frame);
}

/** Reads the rendered chart's logo, rather than the separate uploaded-image preview. */
export async function expectChartLogo(
  studio: Studio,
  expected: { src: string; height: number; alt: string } | null,
  region = 'Line preview',
) {
  const chart = await studio.getByRole('region', { name: region, exact: true }).findElement();
  await expect
    .poll(
      () =>
        Array.from(chart.querySelectorAll('svg image')).map((image) => ({
          src: image.getAttribute('href'),
          height: Number(image.getAttribute('height')),
          alt: image.querySelector('title')?.textContent ?? '',
        })),
      RENDERED_DOWNLOAD,
    )
    .toEqual(expected ? [expected] : []);
}

/** Rejoins wrapped SVG lines so the entire authored source is checked at laptop widths. */
export async function expectChartSource(studio: Studio, expected: string) {
  const chart = await studio
    .getByRole('region', { name: 'Line preview', exact: true })
    .findElement();
  await expect
    .poll(
      () =>
        Array.from(chart.querySelectorAll('svg text'))
          .map((text) => {
            const lines = Array.from(text.querySelectorAll('tspan'));
            return lines.length
              ? lines.map((line) => line.textContent).join(' ')
              : text.textContent;
          })
          .filter((text) => text?.includes('Company annual reports')),
      RENDERED_DOWNLOAD,
    )
    .toEqual([expected]);
}
/** A real PNG padded beyond the logo byte limit, with its image signature intact. */
export function oversizedPngLogo() {
  const binary = atob(PNG_LOGO.slice(PNG_LOGO.indexOf(',') + 1));
  const bytes = new Uint8Array(201 * 1024);
  bytes.set(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  return new File([bytes], 'large.png', { type: 'image/png' });
}
