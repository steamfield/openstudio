/** The available sample charts in the Data step. */

import { referencePatterns } from '@openstudio/core/samples/patterns';
import { type JSX, useRef } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { ChartThumbnail, type ThumbnailKind } from '../../shared/ChartThumbnail';
import { Tile } from '../../ui';

const SAMPLE_THUMBNAILS: Record<string, ThumbnailKind> = {
  line: 'line',
  ranking: 'bar',
  composition: 'area',
  distribution: 'point',
  change: 'range',
  map: 'map',
  table: 'table',
  narrative: 'line',
  relationship: 'point',
  'small-multiples': 'split-bars',
  record: 'column',
};

/** A tile for opening each sample as a new chart. */
export function SampleList(): JSX.Element {
  const { chooseSample } = useEditor();
  const choosingSample = useRef(false);

  async function openSample(id: string) {
    if (choosingSample.current) return;
    choosingSample.current = true;
    try {
      await chooseSample(id);
    } finally {
      choosingSample.current = false;
    }
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      {referencePatterns.map(({ id, title, description }) => (
        <Tile
          key={id}
          name={title}
          hint={description}
          thumbnail={<ChartThumbnail kind={SAMPLE_THUMBNAILS[id]} colored />}
          onPress={() => openSample(id)}
        />
      ))}
    </div>
  );
}
