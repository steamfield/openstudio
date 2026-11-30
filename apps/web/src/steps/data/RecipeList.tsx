/**
 * The recipe's steps in order: each with its label, "Remove", "Move up" and "Move down" buttons
 * named with that label (`Remove “Filtered: year ≥ 2019”`), a "Broken: Apple and Meta are
 * missing" line when the source lacks columns it reads, and "Managed in Columns" instead of
 * buttons for a step the Columns control owns. With no steps it says how steps are added.
 */

import { filterValueText } from '@openstudio/core/operations/recipe-filter';
import { moveRefusal } from '@openstudio/core/operations/recipe-steps';
import { brokenSteps } from '@openstudio/core/recipe/broken';
import { stepLabel } from '@openstudio/core/recipe/labels';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { namesText } from '@openstudio/core/replace-notice';
import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Button } from '../../ui';

const EMPTY_HELP =
  'Nothing has been changed. Stacking, filtering or sorting adds a step here that you can remove. The source rows are never changed.';

const KIND_NAMES: Record<RecipeStep['kind'], string> = {
  filter: 'Filter',
  summarize: 'Summary',
  sort: 'Sort',
  stack: 'Stack',
};

/** "Broken: Apple is missing", or "Broken: Apple and Meta are missing" for several columns. */
function brokenText(missing: readonly string[]): string {
  return `Broken: ${namesText(missing)} ${missing.length === 1 ? 'is' : 'are'} missing`;
}

/** The Recipe section's step list, or the help text when the recipe is empty. */
export function RecipeList(): JSX.Element {
  const { state, apply } = useEditor();
  const project = state.history.present;
  const { recipe } = project;
  if (!recipe.length) return <p className="type-caption text-muted">{EMPTY_HELP}</p>;

  const valueText = (column: string, value: string) => filterValueText(project, column, value);
  const missingByStep = new Map(
    brokenSteps(project.source, recipe).map(({ step, missing }) => [step.id, missing]),
  );
  const canMove = (id: string, to: number) =>
    to >= 0 && to < recipe.length && !moveRefusal(recipe, id, to);
  const move = (id: string, to: number) => apply({ name: 'recipe.moveStep', input: { id, to } });

  return (
    <ul aria-label="Recipe steps" className="grid">
      {recipe.map((step, index) => {
        const missing = missingByStep.get(step.id);
        const label = stepLabel(step, valueText);
        return (
          <li key={step.id} className="grid gap-1 border-b border-line py-2 last:border-b-0">
            <span className="type-body wrap-anywhere">{label}</span>
            {missing && <span className="type-caption text-danger">{brokenText(missing)}</span>}
            {step.owner === 'columns' ? (
              <span className="type-caption text-muted">
                {KIND_NAMES[step.kind]} · Managed in Columns
              </span>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="ghost"
                  aria-label={`Move “${label}” up`}
                  isDisabled={!canMove(step.id, index - 1)}
                  onPress={() => move(step.id, index - 1)}
                >
                  Move up
                </Button>
                <Button
                  variant="ghost"
                  aria-label={`Move “${label}” down`}
                  isDisabled={!canMove(step.id, index + 1)}
                  onPress={() => move(step.id, index + 1)}
                >
                  Move down
                </Button>
                <Button
                  variant="ghost"
                  aria-label={`Remove “${label}”`}
                  onPress={() => apply({ name: 'recipe.removeStep', input: { id: step.id } })}
                >
                  Remove
                </Button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
