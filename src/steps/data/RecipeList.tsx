/**
 * The recipe's steps in order: each with its label, "Remove", "Move up" and "Move down" buttons,
 * a "Broken: <column> is missing" line when the source lacks a column it reads, and "Managed in
 * Columns" instead of buttons for a step the Columns control owns. With no steps it says how
 * steps are added.
 */

import type { JSX } from 'react';
import { listedValueText, moveRefusal } from '../../core/operations/recipe-steps';
import { brokenSteps } from '../../core/recipe/broken';
import { stepLabel } from '../../core/recipe/labels';
import type { RecipeStep } from '../../core/recipe/types';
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

/** The Recipe section's step list, or the help text when the recipe is empty. */
export function RecipeList(): JSX.Element {
  const { state, apply } = useEditor();
  const project = state.history.present;
  const { recipe } = project;
  if (!recipe.length) return <p className="type-caption text-muted">{EMPTY_HELP}</p>;

  const valueText = listedValueText(project);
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
        return (
          <li key={step.id} className="grid gap-1 border-b border-line py-2 last:border-b-0">
            <span className="type-body wrap-anywhere">{stepLabel(step, valueText)}</span>
            {missing && (
              <span className="type-caption text-danger">{`Broken: ${missing.join(', ')} is missing`}</span>
            )}
            {step.owner === 'columns' ? (
              <span className="type-caption text-muted">
                {KIND_NAMES[step.kind]} · Managed in Columns
              </span>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="ghost"
                  isDisabled={!canMove(step.id, index - 1)}
                  onPress={() => move(step.id, index - 1)}
                >
                  Move up
                </Button>
                <Button
                  variant="ghost"
                  isDisabled={!canMove(step.id, index + 1)}
                  onPress={() => move(step.id, index + 1)}
                >
                  Move down
                </Button>
                <Button
                  variant="ghost"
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
