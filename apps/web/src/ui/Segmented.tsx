import { Focusable, Radio, RadioGroup } from 'react-aria-components';
import { classes } from './classes';
import { useFieldContext } from './Field';
import { HoverCard } from './HoverCard';
import { Icon, type IconName } from './Icon';

/**
 * Segmented: a single choice among a few short options in one `line-strong`
 * frame, as the preview width presets. Built as a React Aria RadioGroup, so arrow
 * keys move the selection and exactly one segment is selected.
 */

/** One segment. @throws Never. */
export interface SegmentedOption<T extends string> {
  /** The value reported by `onChange`. */
  value: T;
  /** The segment's accessible name and default visible text. */
  label: string;
  /** Shows an icon with the label on hover. */
  icon?: IconName;
  /** Shows the segment but stops it being chosen. */
  isDisabled?: boolean;
  /** Why this option is unavailable, shown on hover and keyboard focus. */
  disabledReason?: string;
}

/** Props for {@link Segmented}. @throws Never. */
export interface SegmentedProps<T extends string> {
  /** The group's accessible name, such as "Preview width". */
  label: string;
  /** The segments, in order. */
  options: readonly SegmentedOption<T>[];
  /** The selected segment's value; null leaves every segment unselected. */
  value: T | null;
  /** Called with the newly selected value. */
  onChange: (value: T) => void;
  /** Disables every segment. */
  isDisabled?: boolean;
  /** Fills the available width with equal, centered segments. */
  fullWidth?: boolean;
  /** Lets segments wrap onto another row, each at least one control high. */
  wrap?: boolean;
  /** Reduces segment padding for controls beside a number field. */
  compact?: boolean;
}

const FRAME_CLASSES =
  'min-h-control overflow-hidden rounded-xs border border-line-strong bg-canvas';

const SEGMENT_CLASSES =
  // relative: React Aria's visually hidden radio is absolute and must stay inside its segment.
  'type-label relative inline-flex cursor-pointer items-center gap-2 border-l border-line-strong ' +
  // The frame's border sits outside the segments, so on touch each segment is the full 44px.
  'pointer-coarse:min-h-control ' +
  'text-ink-2 transition-chrome first:border-l-0 ' +
  'data-hovered:bg-panel data-hovered:text-ink ' +
  'data-selected:bg-ink data-selected:text-canvas ' +
  'data-disabled:cursor-not-allowed data-disabled:bg-panel data-disabled:text-muted ' +
  'data-focus-visible:focus-ring-inset';

/**
 * A segmented control; the selected segment is filled with `ink`.
 * `fullWidth` makes equal segments, `wrap` allows additional rows, and `compact`
 * reduces padding. Without them, segments use their content width in one row.
 * @throws Never.
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  isDisabled,
  fullWidth = false,
  wrap = false,
  compact = false,
}: SegmentedProps<T>) {
  const field = useFieldContext();
  const describedBy = [field?.descriptionId, field?.errorId].filter(Boolean).join(' ');

  return (
    <RadioGroup
      aria-label={label}
      aria-describedby={describedBy || undefined}
      isInvalid={field?.isInvalid}
      orientation="horizontal"
      value={value}
      onChange={(next) => onChange(next as T)}
      isDisabled={isDisabled}
      className={classes(
        FRAME_CLASSES,
        fullWidth ? 'flex w-full' : 'inline-flex',
        wrap && 'flex-wrap',
      )}
    >
      {options.map((option) => {
        const radio = (
          <Radio
            key={option.value}
            value={option.value}
            aria-label={option.icon ? option.label : undefined}
            isDisabled={option.isDisabled}
            className={classes(
              SEGMENT_CLASSES,
              fullWidth && 'flex-1 justify-center',
              wrap && 'min-h-control',
              option.icon ? 'w-control justify-center' : compact ? 'px-0.5' : 'px-3',
            )}
          >
            {option.icon ? (
              <span title={option.label} className="grid size-full place-items-center">
                <Icon name={option.icon} />
              </span>
            ) : (
              option.label
            )}
          </Radio>
        );
        if (!option.isDisabled || !option.disabledReason) return radio;
        return (
          <HoverCard placement="left" key={option.value} content={option.disabledReason}>
            <Focusable>
              <fieldset
                aria-label={option.label}
                className={classes(
                  'flex border-l border-line-strong first:border-l-0 focus-visible:focus-ring-inset',
                  fullWidth && 'flex-1 basis-6',
                )}
              >
                {radio}
              </fieldset>
            </Focusable>
          </HoverCard>
        );
      })}
    </RadioGroup>
  );
}
