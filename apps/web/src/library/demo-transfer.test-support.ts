/** Shared setup for the Move to my account tests: a browser chart, its theme and a demo member. */

import { chartProject } from '@openstudio/core/test/generate/charts';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { encodeFontData } from '@openstudio/core/theme/files';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { strToU8 } from 'fflate';
import { openBrowserStore } from '../store/open-store';
import { demoMember } from '../test/demo';
import { woff2Bytes } from '../test/fonts';
import { renderStudio } from '../test/studio';
import { readThemeFile } from '../themes/theme-library';

/** The title of the chart saved in the browser before signing in. */
export const BROWSER_TITLE = 'Rents in this browser';

/** A stored theme with one uploaded face, as the theme editor saves it, and the face's bytes. */
export async function heraldWithFont(): Promise<{ theme: StudioTheme; bytes: Uint8Array }> {
  const bytes = await woff2Bytes();
  const theme = await readThemeFile(
    strToU8(
      JSON.stringify({
        format: 'openstudio-theme',
        version: 1,
        id: 'herald',
        name: 'Herald',
        config: { fonts: { family: 'Herald Sans' } },
        fonts: [
          {
            family: 'Herald Sans',
            weight: '400',
            style: 'normal',
            assetId: 'file',
            data: encodeFontData(bytes),
          },
        ],
        footer: { attribution: true },
      }),
    ),
  );
  const fonts = theme.fonts.map(({ data: _data, ...font }) => font);
  return { theme: { ...theme, fonts }, bytes };
}

/** A browser chart with the given theme, or Clarity when none is given. */
export function browserChart(theme?: StudioTheme) {
  const project = chartProject('column', { title: BROWSER_TITLE });
  return theme ? withTheme(project, theme) : project;
}

type Member = Awaited<ReturnType<typeof demoMember>>;

/**
 * Seeds `options` into the browser library, signs a demo member in and mounts the library.
 * `hooks.browser` runs while the page still opens the browser library, before the member signs
 * in; `hooks.member` runs after the member exists, before mount.
 */
export async function signedInDemo(
  options: Parameters<typeof renderStudio>[0] = {},
  hooks: { browser?: () => Promise<void>; member?: (member: Member) => Promise<void> } = {},
) {
  let member!: Member;
  const studio = await renderStudio({
    hash: '#/',
    project: browserChart(),
    ...options,
    beforeMount: async () => {
      await hooks.browser?.();
      member = await demoMember(true);
      await hooks.member?.(member);
    },
  });
  const { store } = await openBrowserStore();
  const [source] = await store.list();
  const copies = async () =>
    (await member.listCharts()).charts.filter(({ title }) => title === BROWSER_TITLE);
  return { studio, member, browser: store, source, copies };
}
