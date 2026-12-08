import { useId } from 'react';
import { FilterDialog, InspectorPanel, RecipeList } from '../../../demo';
import type { StudioProject } from '../../../lib/studio-demo';
import { recipeEntries } from './shape-your-data-project';
import type { ShapeUi } from './shape-your-data-ui';

export type ShapePanelProps = {
  ui: ShapeUi;
  project: StudioProject;
  undoLabel: string | null;
  refusal: string | null;
  onUi: (ui: ShapeUi) => void;
  onApply: () => void;
  onRemove: (id: string) => void;
  onUndo: () => void;
};
function filterDraft(project: StudioProject) {
  const step = project.recipe.find((step) => step.kind === 'filter');
  const condition = step?.kind === 'filter' ? step.conditions[0] : undefined;
  return condition
    ? {
        column: condition.column,
        op: condition.op,
        value:
          'value' in condition
            ? condition.value
            : 'values' in condition
              ? condition.values.join('\n')
              : '',
      }
    : { column: '', op: 'equals', value: '' };
}
export function ShapePanel({
  ui,
  project,
  undoLabel,
  refusal,
  onUi,
  onApply,
  onRemove,
  onUndo,
}: ShapePanelProps) {
  const description = useId();
  return (
    <InspectorPanel title="Editor">
      <div className="flex items-center justify-between gap-2">
        <span className="demo-label">Data</span>
        <span>
          <span id={description} className="sr-only">
            {undoLabel ?? 'Nothing to undo'}
          </span>
          <button
            type="button"
            className="demo-option"
            aria-label="Undo"
            aria-describedby={description}
            title={
              undoLabel
                ? `Undo: ${undoLabel.charAt(0).toLowerCase()}${undoLabel.slice(1)}`
                : 'Nothing to undo'
            }
            disabled={!undoLabel}
            onClick={onUndo}
          >
            Undo
          </button>
        </span>
      </div>
      {ui.dialog ? (
        <FilterDialog
          draft={ui}
          columns={['Date', 'Trips']}
          error={refusal}
          onChange={(draft) => onUi({ ...ui, ...draft })}
          onApply={onApply}
          onClose={() => onUi({ ...ui, dialog: false })}
        />
      ) : (
        <>
          <button
            type="button"
            className="demo-option"
            onClick={() => onUi({ ...ui, dialog: true, ...filterDraft(project) })}
          >
            Filter rows
          </button>
          <button
            type="button"
            className="walkthrough-section"
            aria-expanded={ui.recipeOpen}
            onClick={() => onUi({ ...ui, recipeOpen: !ui.recipeOpen })}
          >
            Recipe{' '}
            <span className="demo-hint">{project.recipe.length ? 'Filter' : 'No steps'}</span>
          </button>
          {ui.recipeOpen ? <RecipeList steps={recipeEntries(project)} onRemove={onRemove} /> : null}
          {refusal ? <p role="alert">{refusal}</p> : null}
        </>
      )}
      <table aria-label="Chart rows" className="w-full text-caption">
        <thead>
          <tr>
            <th className="text-left">Date</th>
            <th className="text-right">Trips</th>
          </tr>
        </thead>
        <tbody>
          {project.spec.data.map((row) => (
            <tr key={String(row.Date)}>
              <td>{String(row.Date).slice(0, 10)}</td>
              <td className="text-right font-mono">{String(row.Trips)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </InspectorPanel>
  );
}
