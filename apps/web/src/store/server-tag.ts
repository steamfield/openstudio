/** Reads the local server's identity without accepting a switch to another chart folder. */
import { readServerTag, type ServerTag } from '@openstudio/library/location';

/** Distinguishes a missing tag from an unreadable tag in the current document. */
export function readDocumentServerTag(): { present: boolean; tag: ServerTag | null } {
  const content =
    globalThis.document?.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]')
      ?.content ?? null;
  return { present: content !== null, tag: readServerTag(content) };
}

/** Fetches the current page's token, refusing a page for a different folder. */
export async function refreshServerTag(
  folder: string,
  fetch: typeof globalThis.fetch,
  signal?: AbortSignal,
): Promise<{ status: 'ready'; tag: ServerTag } | { status: 'unavailable' | 'different-folder' }> {
  const response = await fetch('./', { signal });
  if (!response.ok) return { status: 'unavailable' };
  const page = new DOMParser().parseFromString(await response.text(), 'text/html');
  const tag = readServerTag(
    page.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]')?.content ?? null,
  );
  if (!tag) return { status: 'unavailable' };
  return tag.folder === folder ? { status: 'ready', tag } : { status: 'different-folder' };
}
