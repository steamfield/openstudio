/** Tells this tab and other tabs on the same library that a theme or the default changed. */
import { scopedName } from '../store/library-scope';

/** The theme channel's name before scoping to the active library. */
export const THEMES_CHANNEL = 'openstudio.themes';
export type ThemeEvent = { type: 'themeChanged'; id: string } | { type: 'defaultChanged' };

const sender = crypto.randomUUID();
const listeners = new Set<(event: ThemeEvent) => void>();

function deliver(listener: (event: ThemeEvent) => void, event: ThemeEvent): void {
  try {
    listener(event);
  } catch (cause) {
    console.error('Could not deliver the theme change in this tab.', cause);
  }
}

/** Delivers to this tab's listeners and broadcasts to other tabs. Never throws. */
export function announceThemeChange(event: ThemeEvent): void {
  for (const listener of listeners) deliver(listener, event);
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(scopedName(THEMES_CHANNEL));
    try {
      channel.postMessage({ ...event, sender });
    } finally {
      channel.close();
    }
  } catch (cause) {
    console.warn('Could not announce the theme change.', cause);
  }
}

/** Ignores malformed messages and this tab's own broadcasts. Returns unsubscribe. */
export function onThemeChange(listener: (event: ThemeEvent) => void): () => void {
  listeners.add(listener);
  let channel: BroadcastChannel | undefined;
  const handle = ({ data }: MessageEvent<unknown>): void => {
    if (!data || typeof data !== 'object' || !('type' in data)) return;
    if ('sender' in data && data.sender === sender) return;
    if (data.type === 'defaultChanged') deliver(listener, { type: 'defaultChanged' });
    else if (data.type === 'themeChanged' && 'id' in data && typeof data.id === 'string')
      deliver(listener, { type: 'themeChanged', id: data.id });
  };
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(scopedName(THEMES_CHANNEL));
      channel.addEventListener('message', handle);
    } catch (cause) {
      console.warn('Could not listen for theme changes in other tabs.', cause);
    }
  }
  return () => {
    listeners.delete(listener);
    channel?.removeEventListener('message', handle);
    channel?.close();
  };
}
