/** Session zoom controls and the shared step ladder. */
import { Button, Menu, MenuItem, MenuTrigger, Popover, Separator } from 'react-aria-components';
import { Icon } from '../../ui';

export const ZOOM_LEVELS = [25, 33, 50, 67, 75, 100, 125, 150, 200] as const;

/** One step from the displayed level, clamped at either end. */
export function steppedZoom(level: number, direction: number): number {
  const levels = direction > 0 ? ZOOM_LEVELS : [...ZOOM_LEVELS].reverse();
  return levels.find((value) => (direction > 0 ? value > level : value < level)) ?? level;
}

const BUTTON_CLASSES =
  'h-full inline-flex items-center justify-center text-ink-2 cursor-pointer hover:bg-panel data-pressed:bg-panel data-focus-visible:focus-ring data-disabled:text-muted data-disabled:bg-panel data-disabled:cursor-not-allowed';

/** A fixed frame over the desk, never part of its scrolling or scaled content. */
export function ZoomControl({
  level,
  onLevel,
  onFit,
}: {
  level: number;
  onLevel(level: number): void;
  onFit(): void;
}) {
  return (
    <fieldset
      aria-label="Zoom"
      className="absolute bottom-4 right-4 z-30 flex h-control items-center rounded-xs border border-line-strong bg-canvas"
    >
      <Button
        aria-label="Zoom out"
        isDisabled={level <= 25}
        onPress={() => onLevel(steppedZoom(level, -1))}
        className={`${BUTTON_CLASSES} w-control`}
      >
        <Icon name="minus" />
      </Button>
      <MenuTrigger>
        <Button
          aria-label={`Zoom, ${level}%`}
          className={`${BUTTON_CLASSES} type-data w-13 border-x border-line`}
        >
          {level}%
        </Button>
        <Popover placement="top end" className="overlay-frame">
          <Menu aria-label="Zoom" className="min-w-38 py-1 outline-none">
            <MenuItem onAction={onFit} className="option-row text-ink-2">
              Fit width
            </MenuItem>
            <Separator className="my-1 border-t border-line" />
            {[50, 100, 200].map((value) => (
              <MenuItem
                key={value}
                onAction={() => onLevel(value)}
                className="option-row text-ink-2"
              >
                {value}%
              </MenuItem>
            ))}
          </Menu>
        </Popover>
      </MenuTrigger>
      <Button
        aria-label="Zoom in"
        isDisabled={level >= 200}
        onPress={() => onLevel(steppedZoom(level, 1))}
        className={`${BUTTON_CLASSES} w-control`}
      >
        <Icon name="plus" />
      </Button>
    </fieldset>
  );
}
