/** Refine controls for mark-controls. */
import type { RefineControl } from './controls';
/** Controls supplied by the owning lane. @throws Never. */
export const MARK_CONTROLS: Readonly<Record<string, RefineControl<unknown>>> = {
  'mark.setStack': {
    read() {
      throw new Error('not implemented');
    },
    touches() {
      throw new Error('not implemented');
    },
  },
  'bars.setSpacing': {
    read() {
      throw new Error('not implemented');
    },
    touches() {
      throw new Error('not implemented');
    },
  },
  'lines.setWidth': {
    read() {
      throw new Error('not implemented');
    },
    touches() {
      throw new Error('not implemented');
    },
  },
  'lines.setSeriesStyle': {
    read() {
      throw new Error('not implemented');
    },
    touches() {
      throw new Error('not implemented');
    },
  },
};
