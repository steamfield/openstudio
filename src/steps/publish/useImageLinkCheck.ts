/** Loads a table's image links through an injected loader and returns the Publish checks. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { useEffect, useState } from 'react';
import {
  type ImageColumnLinks,
  type ImageColumnResult,
  imageCheckMessages,
  imageLinks,
  type LinkStatus,
} from './image-links';

/** Loads one link and reports how it loaded. */
export type LoadImageLink = (url: string) => Promise<LinkStatus>;

/** How long a link gets to load, either way, before it counts as not loading. */
const LOAD_TIMEOUT_MS = 5000;

/** Whether the export's CORS fetch of `url` succeeds within the timeout. */
async function fetchesWithCors(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {
      mode: 'cors',
      signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
    });
    if (!response.ok) return false;
    // A body that is not an image would fetch fine and still draw as a placeholder.
    await createImageBitmap(await response.blob());
    return true;
  } catch {
    // A refused, timed-out or undecodable fetch is the answer this check is looking for.
    return false;
  }
}

/** Whether `url` loads as an `<img>` within the timeout. */
function loadsAsImage(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image();
    const timer = setTimeout(() => resolve(false), LOAD_TIMEOUT_MS);
    const settle = (loaded: boolean) => {
      clearTimeout(timer);
      resolve(loaded);
    };
    image.onload = () => settle(true);
    image.onerror = () => settle(false);
    image.src = url;
  });
}

/**
 * `ok` when `fetch(url, { mode: 'cors' })` succeeds within 5 s (the way the PNG export fetches
 * it), else `blocked` when the link loads as an `<img>` within 5 s, else `failed`.
 */
export async function loadForExport(url: string): Promise<LinkStatus> {
  if (await fetchesWithCors(url)) return 'ok';
  return (await loadsAsImage(url)) ? 'blocked' : 'failed';
}

/** Every column's links with how `load` says each one loaded. */
async function checkColumns(
  columns: ImageColumnLinks[],
  load: LoadImageLink,
): Promise<ImageColumnResult[]> {
  return Promise.all(
    columns.map(async (column) => ({
      ...column,
      statuses: await Promise.all(column.links.map(load)),
    })),
  );
}

/** The messages for the links in `key`, which is `JSON.stringify` of an `imageLinks` result. */
async function messagesForLinks(key: string, load: LoadImageLink): Promise<string[]> {
  const columns: ImageColumnLinks[] = JSON.parse(key);
  return imageCheckMessages(await checkColumns(columns, load));
}

/**
 * The image-link warning messages for `spec`, empty while loading and when every link loads.
 * Reruns when the spec's image links change, not on every render. `load` must resolve with a
 * status for every link and not reject.
 */
export function useImageLinkCheck(spec: TableSpec, load: LoadImageLink = loadForExport): string[] {
  const linksKey = JSON.stringify(imageLinks(spec));
  const [checked, setChecked] = useState<{ linksKey: string; messages: string[] }>();

  useEffect(() => {
    let current = true;
    void messagesForLinks(linksKey, load).then((messages) => {
      if (current) setChecked({ linksKey, messages });
    });
    return () => {
      current = false;
    };
  }, [linksKey, load]);

  return checked?.linksKey === linksKey ? checked.messages : [];
}
