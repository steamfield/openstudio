/** Drafted text with blur and Enter commits or frame-coalesced live operations. */

import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { type JSX, useCallback, useEffect, useRef, useState } from 'react';
import { useEditor } from '../editor/EditorProvider';
import { TextArea, TextField } from '../ui';

/** Props for {@link DraftTextField}. */
interface FieldProps {
  /** The accessible name, such as "Title" or "price, row 2". */
  label: string;
  /** The committed text. A new value replaces the draft. */
  value: string;
  /** Makes it a TextArea with this many rows; a single-line TextField otherwise. */
  rows?: number;
  /** Placeholder text. */
  placeholder?: string;
  /** Sets the text in `type-data`, for numbers and format strings. */
  isMono?: boolean;
  /** The single-line field's width: the row (`full`, default) or a short number. */
  width?: 'full' | 'short';
}

/** Local commit behavior, including retries of refused saved text. */
interface CommitProps extends FieldProps {
  onCommit(value: string): void;
  /** Inline refusal from the enclosing Field; retry even when restoring the saved text. */
  error?: string;
  /** Confirms even saved text, such as leaving an empty custom-format editor. */
  commitUnchanged?: boolean;
}

/** One commit mode for a drafted field. @throws Through the supplied operation builder or commit callback. */
export type DraftTextFieldProps =
  | (CommitProps & { operation?: never })
  | (FieldProps & { operation(value: string): TypedOperationCall; onCommit?: never });

/** Keeps a local draft until blur or Enter, preserving focused text across project changes. */
function DraftInput({
  value,
  onCommit,
  error,
  commitUnchanged,
  ...props
}: CommitProps): JSX.Element {
  const { state } = useEditor();
  const project = state.history.present;
  const [saved, setSaved] = useState({ project, value, resetValue: value });
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  // Dragging a note's anchor leaves this field focused. The press came after the typing, so the
  // value it sets replaces the draft; a change the author didn't make doesn't.
  const [pressedElsewhere, setPressedElsewhere] = useState(false);
  useEffect(() => {
    if (!focused) return;
    const field = document.activeElement;
    const press = (event: PointerEvent) => setPressedElsewhere(event.target !== field);
    document.addEventListener('pointerdown', press, true);
    return () => document.removeEventListener('pointerdown', press, true);
  }, [focused]);
  if (saved.project !== project || saved.value !== value) {
    const replaced = pressedElsewhere && saved.value !== value;
    const keepDraft =
      !replaced &&
      ((focused && draft !== saved.resetValue) || (!!error && (focused || saved.value === value)));
    setSaved({ project, value, resetValue: keepDraft ? saved.resetValue : value });
    if (!keepDraft) setDraft(value);
  }
  const commit = () => {
    if (draft === value && !error && !commitUnchanged) return;
    // A submitted draft is no longer unsaved text, so a later edit on the chart may replace it.
    setSaved({ ...saved, resetValue: draft });
    onCommit(draft);
  };
  const input = {
    ...props,
    value: draft,
    onChange: (text: string) => {
      setPressedElsewhere(false);
      setDraft(text);
    },
    onBlur: () => {
      setFocused(false);
      setPressedElsewhere(false);
      commit();
    },
  };
  if (props.rows !== undefined)
    return <TextArea {...input} rows={props.rows} onFocus={() => setFocused(true)} />;
  return (
    <form
      noValidate
      onFocusCapture={() => setFocused(true)}
      className={props.width === 'short' ? 'max-w-full' : 'w-full min-w-0'}
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
    >
      <TextField {...input} />
    </form>
  );
}

function useLiveDraft(value: string) {
  const [draft, setDraft] = useState(value);
  const [previous, setPrevious] = useState(value);
  const [focused, setFocused] = useState(false);
  if (previous !== value) {
    setPrevious(value);
    if (!focused) setDraft(value);
  }
  return { draft, setDraft, setFocused };
}

function useLiveFrames(operation: (value: string) => TypedOperationCall, draft: string) {
  const { applyLive, apply, closeEditGroup } = useEditor();
  const pending = useRef<number | null>(null);
  const group = useRef('');
  const latest = useRef({ draft, operation, applyLive, closeEditGroup });
  latest.current = { draft, operation, applyLive, closeEditGroup };
  const accepted = useRef(true);
  const flush = useCallback(() => {
    if (pending.current === null) return;
    cancelAnimationFrame(pending.current);
    pending.current = null;
    const { draft, operation, applyLive } = latest.current;
    accepted.current = applyLive(operation(draft), group.current);
  }, []);
  useEffect(
    () => () => {
      flush();
      latest.current.closeEditGroup(group.current);
    },
    [flush],
  );
  const schedule = (value: string) => {
    latest.current.draft = value;
    if (pending.current === null) pending.current = requestAnimationFrame(flush);
  };
  const blur = () => {
    flush();
    if (!accepted.current) accepted.current = apply(operation(latest.current.draft));
    closeEditGroup(group.current);
    return accepted.current;
  };
  const focus = () => {
    group.current = crypto.randomUUID();
    accepted.current = true;
  };
  return { schedule, blur, focus };
}

function LiveInput(
  props: FieldProps & { operation(value: string): TypedOperationCall },
): JSX.Element {
  const { draft, setDraft, setFocused } = useLiveDraft(props.value);
  const live = useLiveFrames(props.operation, draft);
  const field = {
    ...props,
    value: draft,
    onChange(value: string) {
      setDraft(value);
      live.schedule(value);
    },
    onBlur() {
      const accepted = live.blur();
      setFocused(false);
      if (accepted) setDraft(props.value);
    },
  };
  return (
    <div
      className="w-full min-w-0"
      onFocusCapture={() => {
        live.focus();
        setFocused(true);
      }}
    >
      {props.rows === undefined ? <TextField {...field} /> : <TextArea {...field} />}
    </div>
  );
}

/** Text that commits live with grouped undo, or on blur with a local draft. @throws Through the supplied operation builder or commit callback. */
export function DraftTextField(props: DraftTextFieldProps): JSX.Element {
  if (props.operation) return <LiveInput {...props} operation={props.operation} />;
  return <DraftInput {...props} />;
}
