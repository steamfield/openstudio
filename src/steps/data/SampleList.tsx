import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { referencePatterns } from '../../patterns';
import { Tile } from '../../ui';
import { ChartThumbnail, type ThumbnailKind } from '../ChartThumbnail';

const SAMPLE_THUMBNAILS: Record<string, ThumbnailKind> = {
  line: 'line',
  ranking: 'bar',
  composition: 'area',
  distribution: 'point',
  change: 'range',
  map: 'map',
  table: 'table',
  narrative: 'line',
};

/** One tile per sample document, with the current sample pressed. */
export function SampleList(): JSX.Element {
  const { state, chooseSample } = useEditor();

  return (
    <div className="grid grid-cols-2 gap-2">
      {referencePatterns.map(({ id, title, description }) => (
        <Tile
          key={id}
          name={title}
          hint={description}
          thumbnail={<ChartThumbnail kind={SAMPLE_THUMBNAILS[id]} />}
          isSelected={state.sample === id}
          onPress={() => chooseSample(id)}
        />
      ))}
    </div>
  );
}
