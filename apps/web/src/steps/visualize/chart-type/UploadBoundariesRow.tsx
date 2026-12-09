/**
 * The geography picker's last row, after the bundled sets: "Upload boundaries", which opens the
 * upload dialog in place of the picker. Drawn as the set rows are, without a selected state, since
 * pressing it opens a dialog rather than choosing.
 */
import { MAX_UPLOAD_BYTES } from '@openstudio/geography/uploaded';
import type { JSX } from 'react';
import { Button } from 'react-aria-components';

/** Props for {@link UploadBoundariesRow}. */
export interface UploadBoundariesRowProps {
  /** Opens the upload dialog. */
  onPress: () => void;
}

// As the set rows: hover takes the panel fill and ink text, keyboard focus the inset ring.
const ROW_CLASSES =
  'grid w-full cursor-pointer gap-0.5 px-2 py-2 text-left text-ink-2 outline-none ' +
  'transition-chrome data-hovered:bg-panel data-hovered:text-ink ' +
  'data-focus-visible:focus-ring-inset';

const LIMIT = `GeoJSON or TopoJSON, up to ${MAX_UPLOAD_BYTES / 1_000_000} MB`;

/** The "Upload boundaries" row, a button named for its first line. */
export function UploadBoundariesRow({ onPress }: UploadBoundariesRowProps): JSX.Element {
  return (
    <div className="-mx-2 -mt-3 py-1">
      <Button aria-label="Upload boundaries" className={ROW_CLASSES} onPress={onPress}>
        <span className="grid grid-cols-[1fr_auto] items-center gap-2">
          <span className="type-body text-ink">Upload boundaries</span>
          <span className="type-caption text-muted">Opens a file</span>
        </span>
        <span className="type-caption text-muted">{LIMIT}</span>
      </Button>
    </div>
  );
}
