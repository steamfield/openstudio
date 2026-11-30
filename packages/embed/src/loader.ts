/**
 * `embed.js`: turns each `div[data-openstudio]` on a host page into a sized, titled iframe of
 * the embed folder it names, resized only by height messages from that iframe.
 */

/** The tallest height, in pixels, the loader accepts from an embed frame. */
export const MAX_EMBED_HEIGHT = 10_000;

/**
 * Mounts every `div[data-openstudio]` in `root` not yet marked `data-openstudio-ready`, and
 * returns a function that stops listening for height messages.
 * @throws Never.
 */
export function loadEmbeds(_root: Document = document): () => void {
  throw new Error('Not implemented: lane 3/b');
}
