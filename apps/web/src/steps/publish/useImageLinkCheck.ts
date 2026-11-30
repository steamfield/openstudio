/** Loads a table's image links through an injected loader and returns the Publish checks. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import {
  type ImageColumnLinks,
  type ImageColumnResult,
  imageCheckMessages,
  imageLinks,
  type LinkStatus,
} from '@openstudio/core/table/image-links';
import { useEffect, useMemo, useState } from 'react';

/** Loads one link and reports how it loaded. */
export type LoadImageLink = (url: string) => Promise<LinkStatus>;

/** How long a link gets to load, either way, before it counts as not loading. */
const LOAD_TIMEOUT_MS = 5000;

/** Whether `url` is an inline `data:` link, which the PNG export keeps as it is. */
function isDataLink(url: string): boolean {
  return url.startsWith('data:');
}

/**
 * Whether the PNG export can inline `url`: a CORS fetch within the timeout that answers 2xx with
 * an `image/` body. A refused, timed-out or non-image fetch is the answer this check looks for.
 */
async function exportCanInline(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {
      mode: 'cors',
      signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
    });
    if (!response.ok) return false;
    return (await response.blob()).type.startsWith('image/');
  } catch {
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
 * How the PNG export will treat `url`. A `data:` link is `ok` when it loads as an `<img>`, else
 * `failed`. Any other link is `ok` when the export's CORS fetch returns an image within 5 s, else
 * `blocked` when it loads as an `<img>` within 5 s, else `failed`.
 */
export async function loadForExport(url: string): Promise<LinkStatus> {
  if (isDataLink(url)) return (await loadsAsImage(url)) ? 'ok' : 'failed';
  if (await exportCanInline(url)) return 'ok';
  return (await loadsAsImage(url)) ? 'blocked' : 'failed';
}

/** Every column's links with how `load` says each one loaded; a link in several columns loads once. */
async function checkColumns(
  columns: ImageColumnLinks[],
  load: LoadImageLink,
): Promise<ImageColumnResult[]> {
  const loading = new Map<string, Promise<LinkStatus>>();
  const loadOnce = (url: string): Promise<LinkStatus> => {
    const started = loading.get(url) ?? load(url);
    loading.set(url, started);
    return started;
  };
  return Promise.all(
    columns.map(async (column) => ({
      ...column,
      statuses: await Promise.all(column.links.map(loadOnce)),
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
  const linksKey = useMemo(() => JSON.stringify(imageLinks(spec)), [spec]);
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
