/** Copy of steps/data/RecipeList: labels come from the walkthrough's real operation. */
export const EMPTY_RECIPE =
  'Nothing has been changed. Stacking, filtering, sorting or deriving adds a step here that you can remove. The source rows are never changed.';
export type RecipeListProps = {
  steps: readonly { id: string; label: string }[];
  onRemove: (id: string) => void;
};
export function RecipeList({ steps, onRemove }: RecipeListProps) {
  if (!steps.length) return <p className="text-caption text-muted">{EMPTY_RECIPE}</p>;
  return (
    <ul aria-label="Recipe steps" className="grid">
      {steps.map(({ id, label }) => (
        <li key={id} className="grid gap-1 border-b border-line py-2 last:border-b-0">
          <span className="text-sm">{label}</span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="demo-option border-transparent px-2 text-caption"
              aria-label={`Move “${label}” up`}
              disabled
            >
              Move up
            </button>
            <button
              type="button"
              className="demo-option border-transparent px-2 text-caption"
              aria-label={`Move “${label}” down`}
              disabled
            >
              Move down
            </button>
            <button
              type="button"
              className="demo-option border-transparent px-2 text-caption"
              aria-label={`Remove “${label}”`}
              onClick={() => onRemove(id)}
            >
              Remove
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
