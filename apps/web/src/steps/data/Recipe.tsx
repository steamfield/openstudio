/** The Data step's editable filter and summary and their row preview. */

import { ProjectFormatError } from '@openstudio/core/errors';
import type { DataPreparation } from '@openstudio/core/operations/data-recipe';
import type { StudioProject } from '@openstudio/core/project';
import { brokenSteps } from '@openstudio/core/recipe/broken';
import { dataFilterRows, dataStepsView, withDataSteps } from '@openstudio/core/recipe/data-steps';
import { groupsRows } from '@openstudio/core/recipe/order';
import { runRecipe } from '@openstudio/core/recipe/run';
import { recipeShape } from '@openstudio/core/recipe/step-fields';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { type JSX, useEffect, useState } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Checkbox, Field, Select } from '../../ui';
import { fieldOptions, fromOption, NONE, toOption, withNone } from '../field-options';
import { gridColumns } from './grid';
import {
  applyBlocker,
  filterFieldOptions,
  filterValueOptions,
  preparationLine,
  SUMMARY_OPTIONS,
  type SummaryOp,
  withGroupBy,
  withSummaryField,
  withSummaryOp,
} from './preparation';
import { RecipeList } from './RecipeList';

/**
 * The refusal the draft's recipe would meet, leaving out steps the project already holds broken.
 * @throws TypeError if a source cell cannot be converted to text.
 */
function draftRefusal(
  project: StudioProject,
  previewRecipe: readonly RecipeStep[],
): string | undefined {
  const { source, sourceFields, sourceKey, recipe } = project;
  const held = new Set(brokenSteps(source, recipe).map(({ step }) => step.id));
  try {
    recipeShape(
      source,
      previewRecipe.filter((step) => !held.has(step.id)),
      sourceFields,
      sourceKey,
    );
  } catch (error) {
    if (error instanceof ProjectFormatError) return error.message;
    throw error;
  }
  return undefined;
}

/** Draft a filter and summary, preview the row counts, and apply or restore. */
export function Recipe(): JSX.Element {
  const { state, apply } = useEditor();
  const project = state.history.present;
  const { source, sourceFields, recipe } = project;
  const [draft, setDraft] = useState(() => dataStepsView(recipe));
  useEffect(() => {
    void source;
    setDraft(dataStepsView(recipe));
  }, [source, recipe]);

  const { filter, summary } = draft;
  const managedSteps = recipe.filter((step) => step.owner === 'columns');
  const hasDataSteps = recipe.some((step) => step.owner === 'data');
  const summaryConflict = summary && managedSteps.some(groupsRows);
  const previewDraft = summaryConflict ? { filter } : draft;
  const options = fieldOptions(source, sourceFields, gridColumns(source, sourceFields));
  const filterRows = dataFilterRows(source, recipe, previewDraft);
  const filterOptions =
    filterRows === source
      ? options
      : filterFieldOptions(filterRows, project.spec.fields, filter?.field);
  const filterFields = withNone(
    filterOptions.map((option, index) => ({ ...option, value: String(index) })),
    'All rows',
  );
  const filterField = filterFields.find(
    (option) => option.value !== NONE && option.label === filter?.field,
  );
  const filterFieldUnavailable = filter && filterRows !== source && !filterField;
  const previewRecipe = withDataSteps(recipe, previewDraft, () => 'preview');
  const draftBlocker = draftRefusal(project, previewRecipe);
  const blocker = summaryConflict
    ? 'A recipe holds one summary step.'
    : (applyBlocker(draft) ??
      (filterFieldUnavailable ? 'Choose a filter field.' : undefined) ??
      draftBlocker);
  const keepValues =
    filter && !filterFieldUnavailable
      ? filterValueOptions(
          filterRows,
          filter.field,
          filterRows === source ? undefined : filter.value,
        )
      : [];
  const keepValue = keepValues.find(
    (option) => option.value !== NONE && option.label === filter?.value,
  );
  const numericOptions = options.filter((option) => option.icon === 'hash');
  // A broken held or draft recipe uses the chart’s last good rows for the count.
  const preview =
    brokenSteps(source, recipe).length || draftBlocker
      ? project.spec.data
      : runRecipe(source, previewRecipe);

  function applyPreparation(preparation: DataPreparation) {
    if (apply({ name: 'data.setPreparation', input: preparation }) && preparation.restore)
      setDraft({});
  }

  function changeSummary(value: string) {
    const next = withSummaryOp(
      draft,
      fromOption(value) as SummaryOp | undefined,
      numericOptions.map((option) => option.value),
    );
    const measure = next.summary?.field;
    setDraft(
      measure && next.summary?.groupby.includes(measure) ? withSummaryField(next, measure) : next,
    );
  }

  return (
    <>
      <RecipeList />
      <Field label="Filter field">
        <Select
          label="Filter field"
          options={filterFields}
          value={filterField?.value ?? (filterFieldUnavailable ? null : NONE)}
          placeholder="Choose a field"
          onChange={(value) => {
            const field = filterFields.find(
              (option) => option.value === value && value !== NONE,
            )?.label;
            setDraft({ ...draft, filter: field ? { field, value: '' } : undefined });
          }}
        />
      </Field>
      {filter && !filterFieldUnavailable && (
        <Field label="Keep value">
          <Select
            label="Keep value"
            options={keepValues}
            value={keepValue?.value ?? NONE}
            onChange={(value) => {
              const label = keepValues.find(
                (option) => option.value === value && value !== NONE,
              )?.label;
              setDraft({ ...draft, filter: { ...filter, value: label ?? '' } });
            }}
          />
        </Field>
      )}
      <Field label="Summary">
        <Select
          label="Summary"
          options={SUMMARY_OPTIONS}
          value={toOption(summary?.op)}
          onChange={changeSummary}
        />
      </Field>
      {summary && (
        <>
          {summary.op !== 'count' && (
            <Field label="Summarize field">
              <Select
                label="Summarize field"
                options={numericOptions}
                value={summary.field || null}
                placeholder="Choose a field"
                onChange={(field) => setDraft(withSummaryField(draft, field))}
              />
            </Field>
          )}
          <Field label="Group by">
            <fieldset aria-label="Group by" className="grid min-w-0">
              {options
                .filter((option) => summary.op === 'count' || option.value !== summary.field)
                .map(({ value, label }) => (
                  <Checkbox
                    key={value}
                    label={label}
                    value={summary.groupby.includes(value)}
                    onChange={(on) => setDraft(withGroupBy(draft, value, on))}
                  />
                ))}
            </fieldset>
          </Field>
        </>
      )}
      <output className="type-caption wrap-anywhere text-muted">
        {preparationLine(source.length, preview.length, previewDraft)}
      </output>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          isDisabled={Boolean(blocker)}
          onPress={() => applyPreparation(draft)}
        >
          Apply preparation
        </Button>
      </div>
      {blocker && <p className="type-caption text-muted">{blocker}</p>}
      {(hasDataSteps || !managedSteps.length) && (
        <div>
          <Button variant="ghost" onPress={() => applyPreparation({ restore: true })}>
            {managedSteps.length ? 'Clear Data preparation' : 'Restore all source rows'}
          </Button>
        </div>
      )}
    </>
  );
}
