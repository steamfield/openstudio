import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { PatternThumbnail } from '../../PatternThumbnail';
import { referencePatterns } from '../../patterns';
import { Tile } from '../../ui';

/**
 * The sample documents the Data step offers. Choosing one starts a new document
 * from it; the command decides where the editor goes next.
 *
 * Lane a: the body of Section "Samples". Each tile's thumbnail becomes a
 * `ChartThumbnail`: line to line, ranking to bar, composition to area,
 * distribution to point, change to range, map to map, table to table, and
 * narrative to line. Interim: the prototype's PatternThumbnail in `data-legacy`.
 */

/** One tile per sample document; the current sample is pressed. */
export function SampleList(): JSX.Element {
  const { state, chooseSample } = useEditor();
  return (
    <section aria-labelledby="sample-list-heading" className="grid gap-2">
      <h2 id="sample-list-heading" className="type-label-strong m-0 text-ink">
        Samples
      </h2>
      <div className="grid grid-cols-2 gap-2">
        {referencePatterns.map((pattern) => (
          <Tile
            key={pattern.id}
            name={pattern.title}
            hint={pattern.description}
            thumbnail={
              <span data-legacy>
                <PatternThumbnail kind={pattern.id} />
              </span>
            }
            isSelected={state.sample === pattern.id}
            onPress={() => chooseSample(pattern.id)}
          />
        ))}
      </div>
    </section>
  );
}
