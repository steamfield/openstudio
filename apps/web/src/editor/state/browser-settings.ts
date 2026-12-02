/** Browser preferences kept outside chart documents. */

import { useSyncExternalStore } from 'react';

const SITE_ADDRESS_KEY = 'openstudio.site-address';

/** Reads the address used in embed snippets. @throws Never. */
export function readSiteAddress(): string {
  try {
    return localStorage.getItem(SITE_ADDRESS_KEY) ?? '';
  } catch (cause) {
    console.warn('Could not read the embed site address from browser storage.', cause);
    return '';
  }
}

/** Remembers the address for the next editor visit. @throws Never. */
export function writeSiteAddress(address: string): void {
  try {
    localStorage.setItem(SITE_ADDRESS_KEY, address);
  } catch (cause) {
    console.warn('Could not remember the embed site address in browser storage.', cause);
  }
}

/** The edge a panel docks to. */
export type PanelSide = 'left' | 'right';

/** Where the assistant and inspector sit and how wide they are; kept in the browser, not the chart. */
export interface LayoutPrefs {
  assistantSide: PanelSide;
  inspectorSide: PanelSide;
  inspectorHidden: boolean;
  assistantWidth: number;
  inspectorWidth: number;
}

/** A panel's width before the author drags it, and the narrowest it goes. */
export const DEFAULT_PANEL_WIDTH = 320;
export const MIN_PANEL_WIDTH = 280;

const LAYOUT_KEY = 'openstudio.layout';
const DEFAULT_LAYOUT: LayoutPrefs = {
  assistantSide: 'left',
  inspectorSide: 'right',
  inspectorHidden: false,
  assistantWidth: DEFAULT_PANEL_WIDTH,
  inspectorWidth: DEFAULT_PANEL_WIDTH,
};

function side(value: unknown, fallback: PanelSide): PanelSide {
  return value === 'left' || value === 'right' ? value : fallback;
}

function width(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= MIN_PANEL_WIDTH
    ? Math.round(value)
    : DEFAULT_PANEL_WIDTH;
}

/** Reads each field on its own, so one bad value falls back without losing the rest. */
function parseLayout(raw: string | null): LayoutPrefs {
  if (raw === null) return DEFAULT_LAYOUT;
  let stored: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_LAYOUT;
    stored = parsed as Record<string, unknown>;
  } catch {
    return DEFAULT_LAYOUT;
  }
  return {
    assistantSide: side(stored.assistantSide, DEFAULT_LAYOUT.assistantSide),
    inspectorSide: side(stored.inspectorSide, DEFAULT_LAYOUT.inspectorSide),
    inspectorHidden: stored.inspectorHidden === true,
    assistantWidth: width(stored.assistantWidth),
    inspectorWidth: width(stored.inspectorWidth),
  };
}

let cachedLayout: { raw: string | null; prefs: LayoutPrefs } | null = null;
const layoutListeners = new Set<() => void>();

function readLayoutRaw(): string | null {
  try {
    return localStorage.getItem(LAYOUT_KEY);
  } catch (cause) {
    console.warn('Could not read the panel layout from browser storage.', cause);
    return null;
  }
}

/** The panel layout, the same object until it changes. @throws Never. */
export function readLayout(): LayoutPrefs {
  const raw = readLayoutRaw();
  if (cachedLayout?.raw !== raw) cachedLayout = { raw, prefs: parseLayout(raw) };
  return cachedLayout.prefs;
}

/** Changes some layout fields, remembers them and tells every subscriber. @throws Never. */
export function writeLayout(change: Partial<LayoutPrefs>): void {
  const next = { ...readLayout(), ...change };
  const raw = JSON.stringify(next);
  try {
    localStorage.setItem(LAYOUT_KEY, raw);
    cachedLayout = { raw, prefs: next };
  } catch (cause) {
    console.warn('Could not remember the panel layout in browser storage.', cause);
    // Keep the change for this page even when storage refuses it.
    cachedLayout = { raw: readLayoutRaw(), prefs: next };
  }
  for (const listener of layoutListeners) listener();
}

function subscribeLayout(listener: () => void): () => void {
  layoutListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === LAYOUT_KEY || event.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    layoutListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** The panel layout, following changes from this tab and others. */
export function useLayoutPrefs(): LayoutPrefs {
  return useSyncExternalStore(subscribeLayout, readLayout);
}
