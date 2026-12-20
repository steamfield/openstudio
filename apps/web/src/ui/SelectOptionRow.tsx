/** The option presentation shared by Select and Combobox. */
import { ListBoxItem, Text } from 'react-aria-components';
import { Icon, type IconName } from './Icon';

/** One choice in a Select or Combobox. */
export interface SelectOption<T extends string> {
  /** The value reported by `onChange`. */
  value: T;
  /** The option's text, shown in the list and in the trigger once chosen. */
  label: string;
  /** A leading icon, used only for a column's type: `text-t`, `hash` or `calendar-blank`. */
  icon?: IconName;
  /** A short muted note at the option's right, such as a column's range "3.6 to 8.1". */
  meta?: string;
  /** Shows the option but stops it being chosen, such as a retained custom order. */
  isDisabled?: boolean;
}

/**
 * Options are `control` height, so 44px on coarse pointers. The focused and the
 * chosen option take the `panel` fill; the chosen one is also weight 600 with a
 * check. A disabled option never looks chosen, even when it is the current
 * value, so the chosen styles apply only while the option is enabled.
 */
const OPTION_CLASSES =
  'option-row text-ink-2 data-focused:text-ink ' +
  'not-data-disabled:data-selected:bg-panel not-data-disabled:data-selected:type-body-strong ' +
  'not-data-disabled:data-selected:text-ink ' +
  'data-disabled:cursor-not-allowed data-disabled:bg-transparent ' +
  'data-disabled:text-muted';

const OPTION_ICON_CLASSES = 'flex text-muted';
const OPTION_META_CLASSES = 'type-data ml-auto pl-4 text-muted';
const OPTION_CHECK_CLASSES = 'ml-auto flex text-ink';

/** One listbox row: the type icon, the label, the muted meta and a check once chosen. */
export function SelectOptionRow({ option }: { option: SelectOption<string> }) {
  return (
    <ListBoxItem
      id={option.value}
      textValue={option.label}
      isDisabled={option.isDisabled}
      className={OPTION_CLASSES}
    >
      {({ isSelected, isDisabled }) => (
        <>
          {option.icon && (
            <span className={OPTION_ICON_CLASSES}>
              <Icon name={option.icon} />
            </span>
          )}
          <Text slot="label">{option.label}</Text>
          {option.meta && (
            <Text slot="description" className={OPTION_META_CLASSES}>
              {option.meta}
            </Text>
          )}
          {isSelected && !isDisabled && (
            <span className={OPTION_CHECK_CLASSES}>
              <Icon name="check" />
            </span>
          )}
        </>
      )}
    </ListBoxItem>
  );
}
