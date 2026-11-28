/** The Data step's editable filter and summary and their row preview. */

import { type JSX, useEffect, useState } from 'react';
import type { Preparation, StudioProject } from '../../core/project';
import { dataFilterRows, dataStepsView, withDataSteps } from '../../core/recipe/data-steps';
import { runRecipe } from '../../core/recipe/run';
import type { RecipeStep } from '../../core/recipe/types';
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

/** Props for {@link Recipe}. */
export interface RecipeProps {
  /** The document whose source rows and preparation the recipe starts from. */
  project: StudioProject;
  /** Applies the updated recipe as one undoable edit. */
  onApply(recipe: RecipeStep[]): void;
}

/** Draft a filter and summary, preview the row counts, and apply or restore. */
export function Recipe({ project, onApply }: RecipeProps): JSX.Element {
  const { source, sourceFields, recipe } = project;
  const [draft, setDraft] = useState(() => dataStepsView(recipe));
  useEffect(() => {
    void source;
    setDraft(dataStepsView(recipe));
  }, [source, recipe]);

  const { filter, summary } = draft;
  const managedSteps = recipe.filter((step) => step.owner === 'columns');
  const summaryConflict = summary && managedSteps.some((step) => step.kind === 'summarize');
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
  const blocker = summaryConflict
    ? 'A recipe holds one summary step.'
    : (applyBlocker(draft) ?? (filterFieldUnavailable ? 'Choose a filter field.' : undefined));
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
  const preview = runRecipe(
    source,
    withDataSteps(recipe, previewDraft, () => 'preview'),
  );

  function apply(preparation: Preparation) {
    onApply(withDataSteps(recipe, preparation, () => crypto.randomUUID()));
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
      <p className="type-caption text-muted">
        Filter first, then summarize. Missing measurements are excluded from statistics. Count
        includes every row. Apply is one undoable edit.
      </p>
      {managedSteps.map((step) => (
        <p key={step.id} className="type-caption text-muted">
          {step.kind === 'filter' ? 'Filter' : 'Summary'} · Managed in Columns
        </p>
      ))}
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
        <Button variant="secondary" isDisabled={Boolean(blocker)} onPress={() => apply(draft)}>
          Apply preparation
        </Button>
      </div>
      {blocker && <p className="type-caption text-muted">{blocker}</p>}
      <div>
        <Button
          variant="ghost"
          onPress={() => {
            setDraft({});
            apply({});
          }}
        >
          {managedSteps.length ? 'Clear Data preparation' : 'Restore all source rows'}
        </Button>
      </div>
    </>
  );
}
