import { builtInTheme } from '@openstudio/core/theme/built-in';
import { expect, it } from 'vitest';
import { openThemeStore } from '../store/open-theme-store';
import { woff2Bytes } from './fonts';
import { renderStudio } from './studio';

it('seeds a theme with its font asset', async () => {
  const bytes = await woff2Bytes();
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const base = builtInTheme('clarity');
  if (!base) throw new Error('Clarity is missing.');
  const theme = {
    ...base,
    id: 'herald',
    name: 'Herald',
    fonts: [{ family: 'Herald Sans', weight: '400', style: 'normal' as const, assetId }],
  };
  await renderStudio({ themes: { stored: [theme], assets: [bytes] } });
  const { themes } = await openThemeStore();
  const record = await themes.get('herald');
  expect(record && JSON.parse(record.body)).toEqual(theme);
  const asset = await themes.getAsset(assetId);
  expect(asset && new Uint8Array(await asset.arrayBuffer())).toEqual(bytes);
});
