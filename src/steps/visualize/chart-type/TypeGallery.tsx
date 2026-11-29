/** The gallery tiles for switching compositions. */
import { type JSX, useId, useMemo } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { ChartThumbnail } from '../../../shared/ChartThumbnail';
import { Tile } from '../../../ui';
import { COMPOSITION_GROUPS, compositionFits, TILE_NAMES } from './gallery';
import { useCommitFailure } from './useCommitFailure';
import { useCompositionRoles } from './useCompositionRoles';

/** The chart-type gallery. */
export function Gallery(): JSX.Element {
  const { spec, state, applyInDialog } = useEditor();
  const headingId = useId();
  const [roles] = useCompositionRoles(spec);
  const { failure, attempt } = useCommitFailure(spec);
  const fits = useMemo(() => compositionFits(spec), [spec]);
  const current = state.history.present.chartType;

  return (
    <div className="grid border-t border-line">
      <p className="type-caption px-3 pt-3 text-muted">
        Axes, labels and annotations are reset for the new composition; Undo restores them.
      </p>
      {COMPOSITION_GROUPS.map((group, index) => (
        <section
          key={group.name}
          className="grid gap-2 border-t border-line p-3 first-of-type:border-t-0"
        >
          <h2 id={`${headingId}-${index}`} className="type-label-strong text-ink">
            {group.name}
          </h2>
          <fieldset
            aria-labelledby={`${headingId}-${index}`}
            className="grid min-w-0 grid-cols-3 gap-2"
          >
            {group.kinds.map((kind) => (
              <Tile
                key={kind}
                name={TILE_NAMES[kind]}
                hint={current === kind ? 'In use' : undefined}
                thumbnail={<ChartThumbnail kind={kind} />}
                isSelected={current === kind}
                disabledReason={fits[kind]}
                onPress={() =>
                  attempt(() =>
                    applyInDialog({ name: 'chartType.choose', input: { type: kind, roles } }),
                  )
                }
              />
            ))}
          </fieldset>
        </section>
      ))}
      {failure && (
        <p key={failure.attempt} role="alert" className="type-caption px-3 pb-3 text-danger">
          {failure.message}
        </p>
      )}
    </div>
  );
}
