/**
 * ColorField: a 20px swatch button and a mono hex input. The swatch opens a
 * color picker in a Popover (React Aria's ColorPicker, ColorArea and
 * ColorSlider). This is the only chrome that shows a chart color; the swatch's
 * fill is its one allowed `style` value.
 *
 * Names: the hex input is named `label` exactly, so a native color input it
 * replaces keeps its name; the swatch button is named "<label>, <value>", as
 * "Bar color, #8a8f98"; the picker is a dialog named `label`.
 */

import { useRef, useState } from 'react';
import {
  ColorField as AriaColorField,
  Button,
  type Color,
  ColorArea,
  ColorPicker,
  ColorSlider,
  ColorThumb,
  Dialog,
  DialogTrigger,
  Input,
  Popover,
  SliderTrack,
} from 'react-aria-components';
import { classes } from './classes';
import { useFieldContext } from './Field';

/** Props for {@link ColorField}. */
export interface ColorFieldProps {
  /** The accessible name, such as "Color for Amazon". */
  label: string;
  /** The color as six lowercase hex digits, such as "#8a8f98". */
  value: string;
  /**
   * Called once per committed color, always as six lowercase hex digits:
   * when the hex input blurs or takes Enter (`#abc` and uppercase are accepted
   * and normalized; anything else reverts), and when the picker closes after a
   * change. Dragging in the picker does not call it on every move, so one
   * interaction is one undo step.
   */
  onChange: (value: string) => void;
  /** Disables the swatch and the input. */
  isDisabled?: boolean;
}

/** A color swatch with a hex input and a picker. */
export function ColorField({ label, value, onChange, isDisabled }: ColorFieldProps) {
  const [picker, setPicker] = useState<{ draft: Color | null } | null>(null);
  const field = useFieldContext();
  const description = [field?.descriptionId, field?.errorId].filter(Boolean).join(' ');

  if (isDisabled && picker) setPicker(null);

  const changePicker = (isOpen: boolean) => {
    setPicker(isOpen && !isDisabled ? { draft: null } : null);
    if (!isOpen && !isDisabled && picker?.draft) {
      const next = picker.draft.toString('hex').toLowerCase();
      if (next !== value) onChange(next);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <DialogTrigger isOpen={picker !== null && !isDisabled} onOpenChange={changePicker}>
        <Swatch label={label} value={value} description={description} isDisabled={isDisabled} />
        <Picker
          label={label}
          value={picker?.draft ?? value}
          onChange={(draft) => setPicker({ draft })}
        />
      </DialogTrigger>
      <HexInput label={label} value={value} onChange={onChange} isDisabled={isDisabled} />
    </div>
  );
}

function Swatch({
  label,
  value,
  description,
  isDisabled,
}: Pick<ColorFieldProps, 'label' | 'value' | 'isDisabled'> & { description: string }) {
  return (
    <Button
      aria-label={`${label}, ${value}`}
      aria-describedby={description || undefined}
      isDisabled={isDisabled}
      className={classes(
        'group grid size-control shrink-0 cursor-pointer place-items-center rounded-xs border-0 bg-transparent p-0',
        'aria-expanded:outline-2 aria-expanded:outline-offset-2 aria-expanded:outline-accent',
        'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-accent',
        'data-hovered:bg-panel data-disabled:cursor-not-allowed',
        'transition-[background-color] duration-fast ease-out motion-reduce:transition-none',
      )}
    >
      <span
        className="size-5 rounded-xs border border-ink/28 bg-panel transition-[border-color] duration-fast ease-out group-data-hovered:border-line-strong group-data-disabled:border-line motion-reduce:transition-none"
        style={isDisabled ? undefined : { backgroundColor: value }}
      />
    </Button>
  );
}

const HEX_SPIN_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

function HexInput({ label, value, onChange, isDisabled }: ColorFieldProps) {
  const field = useFieldContext();
  const description = [field?.descriptionId, field?.errorId].filter(Boolean).join(' ');
  const input = useRef<HTMLInputElement>(null);

  return (
    <AriaColorField
      aria-label={label}
      aria-describedby={description || undefined}
      value={value}
      onChange={(color) => {
        const text = input.current?.value ?? '';
        if (!color || !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(text)) return;
        const next = color.toString('hex').toLowerCase();
        if (next !== value) onChange(next);
      }}
      isDisabled={isDisabled}
      isInvalid={field?.isInvalid}
      isWheelDisabled
      className="w-22 max-w-full"
    >
      <Input
        ref={input}
        onKeyDownCapture={(event) => {
          // Keep native text navigation in place of React Aria's color increments.
          if (HEX_SPIN_KEYS.has(event.key)) event.stopPropagation();
        }}
        render={(props) => (
          <input {...props} value={props.value === value.toUpperCase() ? value : props.value} />
        )}
        className={classes(
          'type-data block h-control w-full rounded-xs border border-line-control bg-canvas px-2 text-ink',
          'transition-[border-color] duration-fast ease-out motion-reduce:transition-none',
          'data-hovered:not-data-invalid:border-line-strong data-invalid:not-data-disabled:border-2 data-invalid:not-data-disabled:border-danger',
          'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-accent',
          'data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:bg-panel data-disabled:text-muted',
        )}
      />
    </AriaColorField>
  );
}

function Picker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Color | string;
  onChange: (color: Color) => void;
}) {
  return (
    <Popover
      offset={8}
      placement="bottom start"
      className="rounded-xs border border-line-strong bg-canvas shadow-overlay"
    >
      <Dialog
        aria-label={label}
        className="grid w-58 gap-2 p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <ColorPicker value={value} onChange={onChange}>
          <ColorArea
            aria-label="Saturation and brightness"
            colorSpace="hsb"
            xChannel="saturation"
            yChannel="brightness"
            className="relative h-32 cursor-crosshair border border-line"
          >
            <ColorThumb className="size-3 rounded-xs border-2 border-canvas outline-1 outline-ink data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-accent" />
          </ColorArea>
          <ColorSlider aria-label="Hue" channel="hue" colorSpace="hsb">
            <SliderTrack className="relative h-3 cursor-pointer border border-line pointer-coarse:h-control">
              <ColorThumb className="top-1/2 h-icon w-2 rounded-xs border-2 border-canvas outline-1 outline-ink data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-accent" />
            </SliderTrack>
          </ColorSlider>
        </ColorPicker>
      </Dialog>
    </Popover>
  );
}
