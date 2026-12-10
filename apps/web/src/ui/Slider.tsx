/**
 * Slider: React Aria's Slider, a 2px rule with a square `ink` thumb, paired with
 * a {@link NumberField} on its right. Both edit the same value: arrow keys on the
 * thumb update the number, and a committed number moves the thumb.
 */

import { Slider as AriaSlider, SliderFill, SliderThumb, SliderTrack } from 'react-aria-components';
import { classes } from './classes';
import { useFieldContext } from './Field';
import { NumberField } from './NumberField';

/** Props for {@link Slider}. @throws Never. */
export interface SliderProps {
  /**
   * The slider's accessible name, such as "Bar spacing". The paired number's
   * name is this label followed by " value", such as "Bar spacing value".
   */
  label: string;
  /** The current value. */
  value: number;
  /** Called as the value changes, from the thumb or the number. */
  onChange: (value: number) => void;
  /** Called once when a drag ends, a key step lands, or the number commits; apply edits here so one gesture is one undo step. */
  onChangeEnd?: (value: number) => void;
  /** The smallest value. */
  minValue: number;
  /** The largest value. */
  maxValue: number;
  /** The increment. Defaults to 1. */
  step?: number;
  /** A unit shown in the paired number, such as "%". */
  unit?: string;
  /** Lets the operation validate typed values while the slider remains bounded. */
  allowsOutOfRange?: boolean;
  /** Disables both the slider and the number. */
  isDisabled?: boolean;
}

/** A slider with its paired number input. @throws Never. */
export function Slider({
  label,
  unit,
  onChange,
  onChangeEnd,
  step = 1,
  allowsOutOfRange,
  ...props
}: SliderProps) {
  const field = useFieldContext();
  const description = [field?.descriptionId, field?.errorId].filter(Boolean).join(' ');

  return (
    <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <AriaSlider
        {...props}
        step={step}
        aria-label={label}
        aria-describedby={description || undefined}
        onChange={onChange}
        onChangeEnd={onChangeEnd}
      >
        <SliderTrack className="group relative mx-2 flex h-control cursor-pointer items-center data-disabled:cursor-not-allowed">
          <div
            className={classes(
              'relative h-0.5 w-full transition-chrome group-data-disabled:bg-line!',
              field?.isInvalid ? 'bg-danger' : 'bg-line-control group-data-hovered:bg-line-strong',
            )}
          >
            <SliderFill className="bg-ink data-disabled:bg-line" />
          </div>
          <SliderThumb
            isInvalid={field?.isInvalid}
            className={classes(
              'top-1/2 h-icon w-3 rounded-xs bg-ink data-disabled:bg-muted',
              'data-focus-visible:focus-ring',
              field?.isInvalid && 'not-data-disabled:border-2 not-data-disabled:border-danger',
            )}
          />
        </SliderTrack>
      </AriaSlider>
      <div className="w-16">
        <NumberField
          {...props}
          minValue={allowsOutOfRange ? undefined : props.minValue}
          maxValue={allowsOutOfRange ? undefined : props.maxValue}
          step={allowsOutOfRange ? undefined : step}
          label={`${label} value`}
          unit={unit}
          onChange={(next) => {
            if (next !== null) {
              onChange(next);
              onChangeEnd?.(next);
            }
          }}
          isRequired
        />
      </div>
    </div>
  );
}
