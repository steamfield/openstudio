/** Reads the optional label a sender adds to a chart link. */

import { linkParameters } from './read-link';

const SOURCE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/** Returns the first source as written, or undefined for a missing or invalid label. */
export function linkSource(parameters: string): string | undefined {
  const source = linkParameters(parameters).get('source');
  return source && SOURCE.test(source) ? source : undefined;
}
