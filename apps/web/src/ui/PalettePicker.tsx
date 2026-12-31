/** Palette selection contract for the Refine inspector. */

import { Button, ListBox, ListBoxItem, Select, SelectValue, Text } from 'react-aria-components';
import { classes } from './classes';
import { useFieldContext } from './Field';
import { Icon } from './Icon';
import { OverlayPopover } from './Overlay';

/** Named color strips and the controlled palette choice. @throws Never. */
export interface PalettePickerProps {
  label: string;
  options: readonly { id: string; name: string; colors: readonly string[]; meta?: string }[];
  value: string;
  isDisabled?: boolean;
  onChange(id: string): void;
}

/**
 * Up to seven swatches of a palette, 80px wide. In the trigger the strip `yields` its width, down
 * to 20px, so the chosen palette's name shows whole.
 */
function ColorStrip({ colors, yields }: { colors: readonly string[]; yields?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={classes(
        'flex h-3 w-20 overflow-hidden border border-swatch-edge',
        yields ? 'min-w-5' : 'shrink-0',
      )}
    >
      {colors.slice(0, 7).map((color, index) => (
        <span key={`${index}-${color}`} className="flex-1" style={{ backgroundColor: color }} />
      ))}
    </span>
  );
}

/** Chooses a named palette with mouse or keyboard. @throws Never. */
export function PalettePicker({ label, options, value, onChange, isDisabled }: PalettePickerProps) {
  const field = useFieldContext();
  const selected = options.find((option) => option.id === value);
  return (
    <Select
      aria-label={label}
      value={value}
      isDisabled={isDisabled}
      onChange={(key) => {
        if (key !== null) onChange(String(key));
      }}
      aria-describedby={
        [field?.descriptionId, field?.errorId].filter(Boolean).join(' ') || undefined
      }
      isInvalid={field?.isInvalid}
      className="group w-full"
    >
      <Button className="type-body flex h-control w-full cursor-pointer items-center gap-2 rounded-xs border border-line-control bg-canvas px-2 text-ink transition-chrome data-hovered:border-line-strong aria-expanded:border-line-strong group-data-invalid:border-danger data-focus-visible:focus-ring data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:bg-panel data-disabled:text-muted">
        {selected && <ColorStrip colors={selected.colors} yields />}
        <SelectValue className="max-w-full shrink-0 grow truncate text-left">
          {({ selectedText }) => selectedText}
        </SelectValue>
        <Icon name="caret-down" />
      </Button>
      <OverlayPopover className="min-w-(--trigger-width) overflow-y-auto">
        <ListBox className="grid py-1 outline-none">
          {options.map((option) => (
            <ListBoxItem
              key={option.id}
              id={option.id}
              textValue={option.name}
              className="option-row text-ink-2 data-selected:bg-panel data-selected:type-body-strong data-selected:text-ink data-focused:text-ink"
            >
              {({ isSelected }) => (
                <>
                  <ColorStrip colors={option.colors} />
                  <Text slot="label">{option.name}</Text>
                  {option.meta && (
                    <Text slot="description" className="type-caption ml-auto text-muted">
                      {option.meta}
                    </Text>
                  )}
                  {isSelected && (
                    <span className="ml-auto flex text-ink">
                      <Icon name="check" />
                    </span>
                  )}
                </>
              )}
            </ListBoxItem>
          ))}
        </ListBox>
      </OverlayPopover>
    </Select>
  );
}
