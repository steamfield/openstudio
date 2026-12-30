/**
 * The recipe's steps in order: each with its label, "Remove", "Move up" and "Move down" buttons
 * named with that label (`Remove “Filtered: year ≥ 2019”`), a "Broken: Apple is missing" or
 * "Broken: Margin is now a source column" line when a read is missing or an output name is taken,
 * and "Managed in Columns" instead of
 * buttons for a step the Columns control owns. With no steps it says how steps are added.
 */

import { filterValueText } from '@openstudio/core/operations/recipe-filter';
import { type BrokenStep, brokenSteps } from '@openstudio/core/recipe/broken';
import { KIND_NAMES, stepLabel } from '@openstudio/core/recipe/labels';
import { moveRefusal } from '@openstudio/core/recipe/order';
import { namesText } from '@openstudio/core/replace-notice';
import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Button } from '../../ui';
import { StackColumns } from './StackColumns';

const EMPTY_HELP =
  'Nothing has been changed. Stacking, filtering, sorting or deriving adds a step here that you can remove. The source rows are never changed.';

/** Describes the missing reads and taken output names of a broken step. */
function brokenText({ missing, taken }: BrokenStep): string {
  const parts = [];
  if (missing.length)
    parts.push(`${namesText(missing)} ${missing.length === 1 ? 'is' : 'are'} missing`);
  if (taken.length)
    parts.push(
      `${namesText(taken)} ${taken.length === 1 ? 'is now a source column' : 'are now source columns'}`,
    );
  return `Broken: ${parts.join('; ')}`;
}

/** The Recipe section's step list, or the help text when the recipe is empty. */
export function RecipeList(): JSX.Element {
  const { state, apply, brokenStepRef, navigate } = useEditor();
  const project = state.history.present;
  const { recipe } = project;
  if (!recipe.length) return <p className="type-caption text-muted">{EMPTY_HELP}</p>;

  const valueText = (column: string, value: string) => filterValueText(project, column, value);
  const brokenByStep = new Map(
    brokenSteps(project.source, recipe).map((broken) => [broken.step.id, broken]),
  );
  const firstBroken = brokenByStep.keys().next().value;
  const canMove = (id: string, to: number) =>
    to >= 0 && to < recipe.length && !moveRefusal(recipe, id, to);
  const move = (id: string, to: number) => apply({ name: 'recipe.moveStep', input: { id, to } });

  return (
    <ul aria-label="Recipe steps" className="grid">
      {recipe.map((step, index) => {
        const broken = brokenByStep.get(step.id);
        const label = stepLabel(step, valueText);
        return (
          <li key={step.id} className="grid gap-1 border-b border-line py-2 last:border-b-0">
            <span className="type-body wrap-anywhere">{label}</span>
            {broken && (
              <span
                ref={step.id === firstBroken ? brokenStepRef : undefined}
                tabIndex={-1}
                className="type-caption text-danger focus:focus-ring-inset"
              >
                {brokenText(broken)}
              </span>
            )}
            {step.owner === 'columns' ? (
              <>
                <span className="type-caption text-muted">
                  {KIND_NAMES[step.kind]} · Managed in Columns
                </span>
                {broken && (
                  <Button
                    variant="ghost"
                    onPress={() => navigate({ name: 'visualize', tab: 'chart-type' })}
                  >
                    Edit in Columns
                  </Button>
                )}
              </>
            ) : (
              <div className="flex flex-wrap gap-2">
                {broken && step.kind === 'stack' && step.owner === 'data' && (
                  <StackColumns step={step} />
                )}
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
