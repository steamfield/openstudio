/** Palette selection contract for the Refine inspector. */
import { Button, ListBox, ListBoxItem, Popover, Select, SelectValue } from 'react-aria-components';
import { useFieldContext } from './Field';
import { Icon } from './Icon';

/** Named color strips and the controlled palette choice. @throws Never. */
export interface PalettePickerProps {
  label: string;
  options: readonly { id: string; name: string; colors: readonly string[] }[];
  value: string;
  onChange(id: string): void;
}

/** A strip of chart-color swatches, hidden from assistive technology. */
export function ColorStrip({ colors, count = 7 }: { colors: readonly string[]; count?: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-3 w-20 shrink-0 overflow-hidden border border-swatch-edge"
    >
      {colors.slice(0, count).map((color, index) => (
        <span key={`${index}-${color}`} className="flex-1" style={{ backgroundColor: color }} />
      ))}
    </span>
  );
}

/** Chooses a named palette with mouse or keyboard. @throws Never. */
export function PalettePicker({ label, options, value, onChange }: PalettePickerProps) {
  const field = useFieldContext();
  const selected = options.find((option) => option.id === value);
  return (
    <Select
      aria-label={label}
      value={value}
      onChange={(key) => {
        if (key !== null) onChange(String(key));
      }}
      aria-describedby={
        [field?.descriptionId, field?.errorId].filter(Boolean).join(' ') || undefined
      }
      isInvalid={field?.isInvalid}
      className="group w-full"
    >
      <Button className="type-body flex h-control w-full cursor-pointer items-center gap-2 rounded-xs border border-line-control bg-canvas px-2 text-ink transition-chrome data-hovered:border-line-strong aria-expanded:border-line-strong group-data-invalid:border-danger data-focus-visible:focus-ring">
        {selected && <ColorStrip colors={selected.colors} />}
        <SelectValue className="min-w-0 flex-1 truncate text-left">
          {({ selectedText }) => selectedText}
        </SelectValue>
        <Icon name="caret-down" />
      </Button>
      <Popover className="overlay-frame min-w-(--trigger-width)">
        <ListBox className="grid py-1 outline-none">
          {options.map((option) => (
            <ListBoxItem
              key={option.id}
              id={option.id}
              textValue={option.name}
              className="option-row text-ink-2 data-selected:border-accent data-selected:bg-panel data-focused:text-ink"
            >
              <ColorStrip colors={option.colors} />
              <span>{option.name}</span>
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}
