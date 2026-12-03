/**
 * The assistant's model picker: a select whose popover searches a long provider
 * list, filters it to free models, and groups it by vendor (DESIGN.md, Model picker).
 */

import type { ModelInfo } from '@openstudio/assistant/model-client';
import { useMemo, useState } from 'react';
import {
  Button as AriaButton,
  Select as AriaSelect,
  Autocomplete,
  Header,
  Input,
  type Key,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  Popover,
  SearchField,
  Text,
} from 'react-aria-components';
import { Icon, Segmented } from '../ui';
import {
  isFree,
  type ModelRow,
  matchesQuery,
  modelMeta,
  modelRow,
  OTHER_SECTION,
  SUGGESTED_SECTION,
  sectionModels,
  TESTED_SECTION,
} from './model-groups';

type Show = 'all' | 'free';

const TRIGGER_CLASSES =
  'type-body flex h-control w-full cursor-pointer items-center justify-between gap-2 ' +
  'rounded-xs border border-line-control bg-canvas px-2 text-left text-ink transition-chrome ' +
  'data-hovered:border-line-strong aria-expanded:border-line-strong data-focus-visible:focus-ring ' +
  'data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:bg-panel data-disabled:text-muted';

const INPUT_CLASSES =
  'type-body h-control w-full rounded-xs border border-line-control bg-canvas px-2 text-ink ' +
  'placeholder:text-muted transition-chrome data-hovered:border-line-strong ' +
  'data-focus-visible:focus-ring [&::-webkit-search-cancel-button]:hidden';

const OPTION_CLASSES =
  'type-body flex min-h-control cursor-pointer items-center gap-2 px-3 text-ink-2 outline-none ' +
  'data-focused:bg-panel data-focused:text-ink data-selected:bg-panel data-selected:text-ink';

const HEADER_CLASSES = 'type-caption sticky top-0 z-10 bg-canvas px-3 pt-2 pb-1 text-muted';

/** Props for {@link ModelPicker}. */
export interface ModelPickerProps {
  compact?: boolean;
  models: readonly ModelInfo[];
  value: string;
  onChange(model: string): void;
  isDisabled?: boolean;
  /** The provider's suggested model ids, in the order the Suggested section lists them. */
  suggestedOrder?: readonly string[];
}

function countLabel(count: number): string {
  return count === 1 ? '1 model' : `${count} models`;
}

function Row({ row, showVendor }: { row: ModelRow; showVendor: boolean }) {
  const meta = modelMeta(row.model);
  const name = showVendor || !row.vendor ? row.model.label : row.name;
  return (
    <ListBoxItem id={row.model.id} textValue={row.model.label} className={OPTION_CLASSES}>
      <Text slot="label" className="min-w-0 truncate">
        {name}
      </Text>
      {meta && (
        <Text slot="description" className="type-data ml-auto shrink-0 pl-4 text-muted">
          {meta}
        </Text>
      )}
    </ListBoxItem>
  );
}

/** A select over the provider's models with search, a free filter and vendor sections. */
export function ModelPicker({
  compact = false,
  models,
  value,
  onChange,
  isDisabled,
  suggestedOrder = [],
}: ModelPickerProps) {
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<Show>('all');
  const hasPrices = models.some((model) => model.pricing);
  const visible = useMemo(
    () => models.filter((model) => (show === 'all' || isFree(model)) && matchesQuery(model, query)),
    [models, show, query],
  );
  const sections = useMemo(() => sectionModels(visible, suggestedOrder), [visible, suggestedOrder]);
  const current = models.find((model) => model.id === value);
  const label = current?.label ?? (value || 'Choose a model');
  const choose = (key: Key | null) => {
    if (typeof key === 'string') onChange(key);
  };

  return (
    <AriaSelect
      aria-label="Model"
      value={value}
      onChange={choose}
      isDisabled={isDisabled}
      onOpenChange={(open) => {
        if (!open) setQuery('');
      }}
      className={compact ? 'min-w-0 max-w-40' : 'w-full'}
    >
      <AriaButton
        aria-label={compact ? `Model: ${label}` : undefined}
        className={
          compact
            ? `type-caption flex h-control w-full cursor-pointer items-center gap-1 px-1 ${value ? 'text-ink-2' : 'text-accent'} data-focus-visible:focus-ring data-disabled:text-muted`
            : TRIGGER_CLASSES
        }
      >
        {/* The picker filters its own collection, so the trigger names the model from props. */}
        <span className="min-w-0 truncate">{label}</span>
        <span className="flex text-muted">
          <Icon name="caret-down" />
        </span>
      </AriaButton>
      <Popover className="flex w-picker flex-col overlay-frame">
        <Autocomplete inputValue={query} onInputChange={setQuery}>
          <div className="flex flex-col gap-2 border-b border-line p-2">
            <SearchField aria-label="Search models" autoFocus>
              <Input placeholder="Search models" className={INPUT_CLASSES} />
            </SearchField>
            {hasPrices && (
              <div className="flex items-center gap-2">
                <Segmented
                  label="Show"
                  options={[
                    { value: 'all', label: 'All' },
                    { value: 'free', label: 'Free' },
                  ]}
                  value={show}
                  onChange={setShow}
                  compact
                />
                <span className="type-caption ml-auto text-muted">
                  {countLabel(visible.length)}
                </span>
              </div>
            )}
          </div>
          <ListBox
            aria-label="Models"
            className="min-h-0 flex-1 overflow-y-auto py-1 outline-none"
            renderEmptyState={() => (
              <p className="type-body px-3 py-2 text-muted">No models match.</p>
            )}
          >
            {query.trim()
              ? visible.map((model) => <Row key={model.id} row={modelRow(model)} showVendor />)
              : sections.map((section) => (
                  <ListBoxSection key={section.title} id={section.title}>
                    <Header className={HEADER_CLASSES}>{section.title}</Header>
                    {section.rows.map((row) => (
                      <Row
                        key={row.model.id}
                        row={row}
                        showVendor={
                          section.title === SUGGESTED_SECTION ||
                          section.title === TESTED_SECTION ||
                          section.title === OTHER_SECTION
                        }
                      />
                    ))}
                  </ListBoxSection>
                ))}
          </ListBox>
        </Autocomplete>
      </Popover>
    </AriaSelect>
  );
}
