/** Drafted text with either blur commits or frame-coalesced live operations. */
import { type JSX, useEffect, useRef, useState } from 'react';
import type { TypedOperationCall } from '../core/operations/registry';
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

/** One commit mode for a drafted field. @throws Through the supplied operation builder or commit callback. */
export type DraftTextFieldProps = FieldProps &
  (
    | { onCommit(value: string): void; operation?: never }
    | { operation(value: string): TypedOperationCall; onCommit?: never }
  );

/** The field with its local draft; remounted by {@link DraftTextField} when `value` changes. */
function DraftInput({
  label,
  value,
  onCommit,
  rows,
  placeholder,
  isMono,
  width,
}: FieldProps & { onCommit(value: string): void }): JSX.Element {
  const [draft, setDraft] = useState(value);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  if (rows !== undefined)
    return (
      <TextArea
        label={label}
        value={draft}
        onChange={setDraft}
        onBlur={commit}
        rows={rows}
        placeholder={placeholder}
        isMono={isMono}
      />
    );
  return (
    <TextField
      label={label}
      value={draft}
      onChange={setDraft}
      onBlur={commit}
      placeholder={placeholder}
      isMono={isMono}
      width={width}
    />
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
  const latest = useRef({ draft, operation, applyLive });
  latest.current = { draft, operation, applyLive };
  const accepted = useRef(true);
  useEffect(
    () => () => {
      if (pending.current !== null) cancelAnimationFrame(pending.current);
    },
    [],
  );
  const flush = () => {
    if (pending.current === null) return;
    cancelAnimationFrame(pending.current);
    pending.current = null;
    const { draft, operation, applyLive } = latest.current;
    accepted.current = applyLive(operation(draft), group.current);
  };
  const schedule = (value: string) => {
    latest.current.draft = value;
    if (pending.current === null) pending.current = requestAnimationFrame(flush);
  };
  const blur = () => {
    flush();
    if (!accepted.current) accepted.current = apply(operation(latest.current.draft));
    closeEditGroup();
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
  return <DraftInput key={props.value} {...props} />;
}
