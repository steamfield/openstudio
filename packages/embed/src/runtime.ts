/**
 * The embed page script. Reads the embed document from `#openstudio-chart`, mounts it in read
 * mode without the reader, replaces the fallback once drawn, and posts its height to the parent.
 */

/** The message the runtime posts to its parent frame whenever its height changes. */
export interface HeightMessage {
  type: 'openstudio:height';
  height: number;
}

/**
 * Mounts the embed document found in `root` into its chart container. On a broken document the
 * fallback stays and one console error starting "OpenStudio embed:" is logged.
 * @throws Never.
 */
export function startEmbed(_root: Document = document): Promise<void> {
  throw new Error('Not implemented: lane 3/b');
}
