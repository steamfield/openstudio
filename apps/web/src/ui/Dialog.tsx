import {
  createContext,
  type ReactElement,
  type ReactNode,
  useCallback,
  useContext,
  useState,
} from 'react';
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { Button } from './Button';
import { renderOverlay, useOpeningKey } from './Overlay';

/**
 * Dialog: React Aria's Modal and Dialog, a popover frame centered over a flat
 * translucent `ink` backdrop. The head holds the title in
 * `type-headline-small` and a close icon button named "Close <title>"; the
 * actions sit on a `line` rule at the foot. Focus moves inside and is trapped;
 * Escape, the close button or a press on the backdrop close it, and focus
 * returns to the element that had it before opening.
 */

/** Props for {@link Dialog}. */
export interface DialogProps {
  /** The heading and the dialog's accessible name, such as "Start with your data". */
  title: string;
  wide?: boolean;
  /** Anchor growing content to the top so controls stay under the pointer. */
  alignTop?: boolean;
  /** Whether the dialog is open. Controlled, so any code can open it. */
  isOpen: boolean;
  /** Called with false when the author dismisses it. */
  onOpenChange: (isOpen: boolean) => void;
  /** The dialog body, in `type-body-large`. */
  children: ReactNode;
  /** The foot's buttons, the primary last. */
  actions?: ReactNode;
}

/** A flat translucent ink over the page, with no blur. */
const BACKDROP_CLASSES =
  'overlay-motion [--overlay-offset:0px] fixed inset-0 flex justify-center bg-scrim overflow-hidden p-4';
const FRAME_CLASSES = 'flex max-h-full max-w-full flex-col overlay-frame';
const DIALOG_CLASSES = 'flex min-h-0 flex-col outline-none';
const HEAD_CLASSES = 'flex shrink-0 items-start justify-between gap-2 px-4 pt-4 pb-2';
const TITLE_CLASSES = 'type-headline-small text-ink';
const BODY_CLASSES = 'type-body-large grid min-h-0 gap-3 overflow-auto px-4 pb-4 text-ink-2';
const FOOT_CLASSES = 'flex shrink-0 justify-end gap-2 border-t border-line px-4 py-3';

const DepartingDialog = createContext<((node: HTMLDivElement | null) => void) | undefined>(
  undefined,
);

/**
 * Keeps a conditionally rendered dialog mounted during its exit, then releases its form state.
 * A dialog that stays mounted can use isOpen directly.
 */
export function DialogPresence({
  children,
}: {
  children?: ReactElement | null | undefined | false;
}) {
  const parent = useContext(DepartingDialog);
  const [last, setLast] = useState(children);
  const key = useOpeningKey(Boolean(children));
  if (children && children !== last) setLast(children);
  const release = useCallback((node: HTMLDivElement | null) => {
    if (!node) setLast(null);
  }, []);
  return (
    <DepartingDialog.Provider key={key} value={parent ?? (children ? undefined : release)}>
      {children || last}
    </DepartingDialog.Provider>
  );
}

/** A modal dialog. */
export function Dialog(props: DialogProps) {
  // Keep the last open layout even if closing also clears the underlying form.
  return <DialogPresence>{props.isOpen && <DialogFrame {...props} />}</DialogPresence>;
}

function DialogFrame({ title, wide, alignTop, onOpenChange, children, actions }: DialogProps) {
  const departing = useContext(DepartingDialog);
  return (
    <ModalOverlay
      ref={departing}
      render={renderOverlay}
      isOpen={!departing}
      onOpenChange={onOpenChange}
      isDismissable
      className={BACKDROP_CLASSES + (alignTop ? ' items-start' : ' items-center')}
    >
      <Modal className={FRAME_CLASSES + (wide ? ' w-280' : ' w-110')}>
        <AriaDialog className={DIALOG_CLASSES}>
          <div className={HEAD_CLASSES}>
            <Heading slot="title" className={TITLE_CLASSES}>
              {title}
            </Heading>
            <Button
              variant="ghost"
              icon="close"
              aria-label={`Close ${title}`}
              onPress={() => onOpenChange(false)}
            />
          </div>
          <div className={BODY_CLASSES}>{children}</div>
          {actions && <div className={FOOT_CLASSES}>{actions}</div>}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
