/** Bun hooks are installed by each consuming file, never as a cached module side effect. */
import { afterEach } from 'bun:test';
import { assertUpstreamsHandled } from './upstream';
export function wireUpstreams(): void {
  afterEach(assertUpstreamsHandled);
}
