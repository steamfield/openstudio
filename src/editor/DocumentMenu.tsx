import { type JSX, type KeyboardEvent, useRef, useState } from 'react';
import { DRAFT_KEY, type RecoveryDraft } from '../drafts';
import { Button, Field, Icon, Popover, TextField } from '../ui';
import { useEditor } from './EditorProvider';

/**
 * The document menu: the title in the top bar opens a popover with the Name
 * field, then the project, JSON, import and draft actions. It is a Popover, not
 * a Menu, because a text field inside a menu fights the menu's focus handling.
 * Every action closes the popover before it runs. The typed name commits when
 * the popover closes, by any path but Escape, never when focus moves inside it,
 * so Escape discards it from any focus position.
 */

/** One action in the menu's column of buttons. */
interface MenuAction {
  label: string;
  run: () => void;
}

/** The download button's name for each recovery draft, as the old footer's picker named them. */
function recoveryLabel(draft: RecoveryDraft, index: number, count: number): string {
  if (count === 1) return 'Download recovery draft';
  if (draft.key === DRAFT_KEY) return 'Download original draft (unsaved recovery)';
  return `Download recovered draft ${index + 1}`;
}

/** The menu's actions in the order the control table gives them. */
function useMenuActions(): MenuAction[] {
  const { state, dispatch, downloadProject, reopenDraft, downloadRecovery } = useEditor();
  const { recoveries } = state;
  return [
    { label: 'Download project', run: downloadProject },
    { label: 'View JSON', run: () => dispatch({ type: 'dialogOpened', dialog: 'json' }) },
    { label: 'Import project', run: () => dispatch({ type: 'dialogOpened', dialog: 'import' }) },
    { label: 'Reopen draft', run: reopenDraft },
    ...recoveries.map((draft, index) => ({
      label: recoveryLabel(draft, index, recoveries.length),
      run: () => downloadRecovery(draft.key),
    })),
  ];
}

/** The title's menu: rename, download, JSON, import and the draft actions. */
export function DocumentMenu(): JSX.Element {
  const { title, rename } = useEditor();
  const actions = useMenuActions();
  const [isOpen, setOpen] = useState(false);
  const [name, setName] = useState(title);
  // Escape's keydown sets its flag and the close it causes reads it in the same
  // event, and a close may be reported while already closed, so both flags live
  // in refs rather than render state.
  const isDiscarding = useRef(false);
  const isClosed = useRef(true);

  const changeOpen = (next: boolean) => {
    if (next) {
      isDiscarding.current = false;
      setName(title);
    } else if (!isClosed.current && !isDiscarding.current) {
      rename(name);
    }
    isClosed.current = !next;
    setOpen(next);
  };
  const markEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape') isDiscarding.current = true;
  };
  const closeThenRun = (action: MenuAction) => {
    changeOpen(false);
    action.run();
  };

  const trigger = (
    <Button variant="ghost" aria-label={`${title}, document menu`}>
      <span className="type-body-strong min-w-0 max-w-56 truncate text-ink sm:max-w-80">
        {title}
      </span>
      <span className="flex text-muted">
        <Icon name="caret-down" />
      </span>
    </Button>
  );
  return (
    <Popover label={title} trigger={trigger} isOpen={isOpen} onOpenChange={changeOpen}>
      <div className="grid w-60 max-w-full gap-2" onKeyDownCapture={markEscape}>
        <Field label="Name" layout="stack">
          <TextField label="Name" value={name} onChange={setName} />
        </Field>
        <div className="flex flex-col items-start border-t border-line pt-2">
          {actions.map((action) => (
            <Button key={action.label} variant="ghost" onPress={() => closeThenRun(action)}>
              {action.label}
            </Button>
          ))}
        </div>
      </div>
    </Popover>
  );
}
