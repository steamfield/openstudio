/** The shared multiple-choice field contract. */

import {
  Select as AriaSelect,
  Button,
  ListBox,
  ListBoxItem,
  SelectValue,
  Text,
} from 'react-aria-components';
import { Field, useFieldContext } from './Field';
import { Icon } from './Icon';
import { OverlayPopover } from './Overlay';

/**
 * The choices, current selection and change callback for MultiSelect.
 * @throws Never.
 */
export interface MultiSelectProps {
  label: string;
  options: readonly { id: string; name: string }[];
  selected: readonly string[];
  onChange(ids: string[]): void;
  description?: string;
  /** What the trigger reads with nothing chosen; "None" unless an empty choice means a default. */
  emptyText?: string;
}

/**
 * A labelled React Aria Select with multiple selection and help below its trigger.
 * @throws Never.
 */
export function MultiSelect(props: MultiSelectProps) {
  return (
    <Field label={props.label} help={props.description}>
      <MultiSelectControl {...props} />
    </Field>
  );
}

const TRIGGER_CLASSES =
  'type-body flex h-control w-full cursor-pointer items-center justify-between gap-2 ' +
  'rounded-xs border border-line-control bg-canvas px-2 text-left text-ink transition-chrome ' +
  'data-hovered:border-line-strong aria-expanded:border-line-strong ' +
  'group-data-invalid:border-danger data-focus-visible:focus-ring';
const OPTION_CLASSES =
  'option-row text-ink-2 data-focused:text-ink data-selected:bg-panel ' +
  'data-selected:type-body-strong data-selected:text-ink';

/** A short summary in selection order, with the full selection available on hover. */
function selectionText(names: string[], emptyText: string): string {
  if (!names.length) return emptyText;
  const first = names.slice(0, 2).join(', ');
  return names.length > 2 ? `${first} and ${names.length - 2} more` : first;
}

/** Reads the field context so its help and error describe the trigger. */
function MultiSelectControl({
  label,
  options,
  selected,
  onChange,
  emptyText = 'None',
}: MultiSelectProps) {
  const field = useFieldContext();
  const names = selected.flatMap((id) => options.find((option) => option.id === id)?.name ?? []);
  const describedBy = [field?.descriptionId, field?.errorId].filter(Boolean).join(' ');
  return (
    <AriaSelect
      aria-label={label}
      aria-describedby={describedBy || undefined}
      isInvalid={field?.isInvalid}
      selectionMode="multiple"
      value={[...selected]}
      onChange={(keys) =>
        onChange(options.filter((option) => keys.includes(option.id)).map((option) => option.id))
      }
      className="group min-w-0 w-full"
    >
      <MultiSelectTrigger names={names} emptyText={emptyText} />
      <OverlayPopover className="min-w-(--trigger-width) overflow-y-auto">
        <ListBox className="grid py-1 outline-none">
          {options.map((option) => (
            <MultiSelectOption key={option.id} option={option} />
          ))}
        </ListBox>
      </OverlayPopover>
    </AriaSelect>
  );
}

/** The trigger truncates the summary while retaining every chosen name on hover. */
function MultiSelectTrigger({ names, emptyText }: { names: string[]; emptyText: string }) {
  return (
    <Button className={TRIGGER_CLASSES}>
      <SelectValue className="min-w-0 truncate" title={names.join(', ') || emptyText}>
        {selectionText(names, emptyText)}
      </SelectValue>
      <span className="flex shrink-0 text-muted">
        <Icon name="caret-down" />
      </span>
    </Button>
  );
}

/** An option keeps its check while other options are toggled. */
function MultiSelectOption({ option }: { option: MultiSelectProps['options'][number] }) {
  return (
    <ListBoxItem id={option.id} textValue={option.name} className={OPTION_CLASSES}>
      {({ isSelected }) => (
        <>
          <Text slot="label">{option.name}</Text>
          {isSelected && (
            <span className="ml-auto flex text-ink">
              <Icon name="check" />
            </span>
          )}
        </>
      )}
    </ListBoxItem>
  );
}
