import type { ReaderSelection } from '@opendata-ai/openchart-core';

/** The chart selection the editor starts from and returns to. */

/** No observation previewed or pinned. */
export const EMPTY_SELECTION: ReaderSelection = { preview: null, pinned: [], announcement: '' };
