export const THEMES_CHANNEL = 'openstudio.themes';
export type ThemeEvent = { type: 'themeChanged'; id: string } | { type: 'defaultChanged' };
/** Delivers to this tab's listeners and broadcasts to other tabs. Never throws. */
export function announceThemeChange(_event: ThemeEvent): void {
  throw new Error('Not implemented: announceThemeChange');
}
/** Ignores malformed messages and this tab's own broadcasts. Returns unsubscribe. */
export function onThemeChange(_listener: (event: ThemeEvent) => void): () => void {
  throw new Error('Not implemented: onThemeChange');
}
