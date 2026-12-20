/**
 * Names this tab's browser-wide coordination (chart locks, the library channel, the theme
 * channel) for the library it opened. On the demo, the browser's library and the server's share
 * one origin, so a tab on the server's library uses names of its own and never hears, flushes or
 * locks out a tab on the browser's. Everywhere else the names stay as they always were.
 */
import type { StoreLocation } from '@openstudio/library/location';
import { demoEnabled } from './demo-mode';

let suffix = '';

/** The suffix a library's names carry: empty except for a server library on the demo page. */
export function libraryScope(location: StoreLocation, demo: boolean): string {
  return demo && location.kind === 'server' ? `@${location.host}` : '';
}

/**
 * Makes `location` this tab's active library for coordination. Call it once the library opens,
 * before anything claims a chart or listens for changes.
 */
export function enterLibrary(location: StoreLocation): void {
  suffix = libraryScope(location, demoEnabled());
}

/** `name` as this tab's active library calls it. */
export function scopedName(name: string): string {
  return `${name}${suffix}`;
}
