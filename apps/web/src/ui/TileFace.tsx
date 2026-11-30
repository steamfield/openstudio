/** Shared thumbnail, name and caption for chart-type tiles. */
import type { ReactNode } from 'react';

interface TileFaceProps {
  name: string;
  thumbnail: ReactNode;
  caption?: string;
  captionId: string;
  hideCaption?: boolean;
}

/**
 * Shows tile content with an optional caption that can describe its parent control.
 * @throws Never.
 */
export function TileFace({ name, thumbnail, caption, captionId, hideCaption }: TileFaceProps) {
  return (
    <>
      <span aria-hidden="true" className="block h-14 [&_svg]:size-full">
        {thumbnail}
      </span>
      <span className="flex flex-col">
        <span className="type-label">{name}</span>
        {caption && (
          <span id={captionId} aria-hidden={hideCaption} className="text-muted">
            {caption}
          </span>
        )}
      </span>
    </>
  );
}
