import { type JSX, type KeyboardEvent, type ReactNode, useId, useRef, useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { classes, Icon } from '../ui';

/**
 * The step's aside. From `lg` up it is the docked inspector column and the
 * sheet chrome is gone. Below `lg` it is a bottom sheet, as the Phone mock: a
 * handle row that is always visible over the canvas, and the step's content
 * under it, collapsed on mount. The sheet is not modal: it sticks to the bottom
 * of the window and the page above it keeps scrolling and taking presses.
 * Collapsed, the content is hidden with `display: none`, never unmounted, so
 * the tabs keep their selection and unfinished choices. Escape inside the
 * expanded sheet collapses it and returns focus to the handle.
 */

/** Props for {@link PhoneSheet}. */
export interface PhoneSheetProps {
  /** The aside's accessible name, such as "Inspector" or "Publish". */
  label: string;
  /** Where the author is, shown in the handle row, such as "Refine". */
  place: string;
  /** The step's aside content: the same instances at every width. */
  children: ReactNode;
}

/**
 * Below `lg` the aside fills the space the canvas leaves, in `panel` like the
 * desk, and pins the sheet to its bottom edge; it sticks to the window's bottom
 * when the page is taller than the window.
 */
const ASIDE_CLASSES =
  'min-w-0 max-lg:sticky max-lg:bottom-0 max-lg:z-10 max-lg:flex max-lg:flex-1 max-lg:flex-col ' +
  'max-lg:justify-end max-lg:bg-panel ' +
  'lg:col-start-2 lg:row-start-3 lg:overflow-auto lg:border-l lg:border-line-strong';
/**
 * Expanded, the sheet scrolls inside itself and stays below the window's middle,
 * as the mock's 392px of 844, so whatever is scrolled to the center is never under it.
 */
const SHEET_CLASSES =
  'max-lg:flex max-lg:max-h-[45dvh] max-lg:min-h-0 max-lg:flex-col max-lg:border-t ' +
  'max-lg:border-line-strong max-lg:bg-canvas';
const HANDLE_CLASSES =
  'type-label-strong flex min-h-sheet-handle w-full shrink-0 cursor-pointer flex-col items-center justify-center ' +
  'gap-1.5 border-b border-line text-ink lg:hidden ' +
  'data-hovered:bg-panel data-focus-visible:-outline-offset-2 data-focus-visible:outline-2 ' +
  'data-focus-visible:outline-accent';
const CONTENT_CLASSES =
  'max-lg:min-h-0 max-lg:flex-1 max-lg:overflow-y-auto max-lg:overscroll-contain';

/** The handle row: the mock's grab bar, then the current place with a caret that says which way it goes. */
function HandleFace({ place, isExpanded }: { place: string; isExpanded: boolean }): JSX.Element {
  return (
    <>
      <span aria-hidden="true" className="h-0.75 w-9 bg-line-strong" />
      <span className="inline-flex items-center gap-1">
        {place}
        <span className={classes('text-muted', !isExpanded && 'rotate-180')}>
          <Icon name="caret-down" />
        </span>
      </span>
    </>
  );
}

/** The step's aside: docked from `lg` up, a collapsible bottom sheet below it. */
export function PhoneSheet({ label, place, children }: PhoneSheetProps): JSX.Element {
  const [isExpanded, setExpanded] = useState(false);
  const handleRef = useRef<HTMLButtonElement>(null);
  const contentId = useId();
  const collapseOnEscape = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key !== 'Escape' || event.defaultPrevented || !isExpanded) return;
    // Events from portaled popovers bubble here through React; only the sheet's own focus counts.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (!handleRef.current?.checkVisibility()) return;
    setExpanded(false);
    handleRef.current.focus();
  };
  return (
    <aside aria-label={label} className={ASIDE_CLASSES} onKeyDown={collapseOnEscape}>
      <div className={SHEET_CLASSES}>
        <AriaButton
          ref={handleRef}
          aria-label={`Editor panel, ${place}`}
          aria-expanded={isExpanded}
          aria-controls={contentId}
          onPress={() => setExpanded(!isExpanded)}
          className={HANDLE_CLASSES}
        >
          <HandleFace place={place} isExpanded={isExpanded} />
        </AriaButton>
        <div id={contentId} className={classes(CONTENT_CLASSES, !isExpanded && 'max-lg:hidden')}>
          {children}
        </div>
      </div>
    </aside>
  );
}
