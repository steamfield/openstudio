import { Button as AriaButton } from 'react-aria-components';
import { Icon, type IconName, Tooltip } from '../ui';

/** Draws the panel's compact actions with an accessible name and a matching tooltip. */
export function AssistantAction({
  name,
  tooltip = name,
  icon,
  disabled,
  primary,
  highlighted,
  onPress,
}: {
  name: string;
  tooltip?: string;
  icon: 'send' | 'suggest' | 'rows' | 'provider' | 'stop' | 'discard';
  disabled?: boolean;
  primary?: boolean;
  /** Indicates an active setting without turning its disclosure into a toggle. */
  highlighted?: boolean;
  onPress?: () => void;
}) {
  const icons: Record<'send' | 'suggest' | 'rows' | 'provider' | 'stop' | 'discard', IconName> = {
    send: 'paper-plane-tilt',
    suggest: 'chart-bar',
    rows: 'rows',
    provider: 'sliders-horizontal',
    stop: 'stop',
    discard: 'close',
  };
  return (
    <Tooltip content={tooltip}>
      <AriaButton
        aria-label={name}
        isDisabled={disabled}
        onPress={onPress}
        className={`inline-flex h-control w-control shrink-0 cursor-pointer items-center justify-center rounded-xs transition-chrome data-focus-visible:focus-ring data-disabled:cursor-not-allowed data-disabled:text-muted ${primary ? 'bg-accent text-accent-ink data-hovered:bg-ink data-disabled:bg-panel' : highlighted ? 'bg-ink text-canvas data-hovered:bg-ink-2' : 'text-ink-2 data-hovered:bg-panel'}`}
      >
        <Icon name={icons[icon]} />
      </AriaButton>
    </Tooltip>
  );
}
