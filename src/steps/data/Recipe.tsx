import { type JSX, useEffect, useState } from 'react';
import { type Preparation, prepareRows, type StudioProject } from '../../project';
import { Button, Checkbox, Field, Select } from '../../ui';
import { fieldOptions, fromOption, NONE, toOption, withNone } from '../field-options';
import { gridColumns } from './grid';
import {
  applyBlocker,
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
  /** Applies a preparation as one undoable edit. */
  onApply(preparation: Preparation): void;
}

/** Draft a filter and summary, preview the row counts, and apply or restore. */
export function Recipe({ project, onApply }: RecipeProps): JSX.Element {
  const { source, sourceFields, preparation } = project;
  const [draft, setDraft] = useState(preparation);
  useEffect(() => {
    void source;
    setDraft(preparation);
  }, [source, preparation]);

  const { filter, summary } = draft;
  const options = fieldOptions(source, sourceFields, gridColumns(source, sourceFields));
  const filterFields = withNone(
    options.map((option, index) => ({ ...option, value: String(index) })),
    'All rows',
  );
  const filterField = filterFields.find(
    (option) => option.value !== NONE && option.label === filter?.field,
  );
  const keepValues = filter ? filterValueOptions(source, filter.field) : [];
  const keepValue = keepValues.find(
    (option) => option.value !== NONE && option.label === filter?.value,
  );
  const numericOptions = options.filter((option) => option.icon === 'hash');
  const blocker = applyBlocker(draft);
  const preview = prepareRows(source, draft);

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
      <Field label="Filter field">
        <Select
          label="Filter field"
          options={filterFields}
          value={filterField?.value ?? NONE}
          onChange={(value) => {
            const field = filterFields.find(
              (option) => option.value === value && value !== NONE,
            )?.label;
            setDraft({ ...draft, filter: field ? { field, value: '' } : undefined });
          }}
        />
      </Field>
      {filter && (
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
            {/* biome-ignore lint/a11y/useSemanticElements: Field supplies the visible label for this group. */}
            <div role="group" aria-label="Group by" className="grid min-w-0">
              {options
                .filter((option) => option.value !== summary.field)
                .map(({ value, label }) => (
                  <Checkbox
                    key={value}
                    label={label}
                    value={summary.groupby.includes(value)}
                    onChange={(on) => setDraft(withGroupBy(draft, value, on))}
                  />
                ))}
            </div>
          </Field>
        </>
      )}
      <output className="type-caption wrap-anywhere text-muted">
        {preparationLine(source.length, preview.length, draft)}
      </output>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" isDisabled={Boolean(blocker)} onPress={() => onApply(draft)}>
          Apply preparation
        </Button>
      </div>
      {blocker && <p className="type-caption text-muted">{blocker}</p>}
      <div>
        <Button
          variant="ghost"
          onPress={() => {
            setDraft({});
            onApply({});
          }}
        >
          Restore all source rows
        </Button>
      </div>
    </>
  );
}
