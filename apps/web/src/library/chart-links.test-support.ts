/** How library browser tests name and address chart links. */

import { openStore } from '../store/open-store';

/** The editor address a library link opens for a chart. */
export function editorHref(id: string): string {
  return `#/chart/${id}/visualize/refine`;
}

/** The name the library gives a chart shown with its six-character id. */
export function withId(title: string, id: string): string {
  return `${title} · ID ${id.slice(0, 6)}`;
}

/** The ids and titles of the live charts, newest first, as the library lists them. */
export async function storedCharts(): Promise<{ id: string; title: string }[]> {
  const { store } = await openStore();
  return (await store.list()).map(({ id, title }) => ({ id, title }));
}
