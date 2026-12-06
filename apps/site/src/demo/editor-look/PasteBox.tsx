/** Imitates apps/web/src/library/ImportBox.tsx. */
import { type Ref, useId } from 'react';

export type PasteBoxProps = {
  label?: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  textareaRef?: Ref<HTMLTextAreaElement>;
  inert?: boolean;
};

export function PasteBox({
  label = 'Your data',
  placeholder,
  value,
  onChange,
  onSubmit,
  textareaRef,
  inert,
}: PasteBoxProps) {
  const id = useId();
  return (
    <form
      className="demo-paste"
      onSubmit={(event) => {
        event.preventDefault();
        if (!inert) onSubmit(value);
      }}
    >
      <label className="demo-paste-label" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        ref={textareaRef}
        className="demo-paste-box"
        placeholder={placeholder}
        rows={8}
        spellCheck={false}
        value={value}
        readOnly={inert}
        aria-disabled={inert || undefined}
        title={inert ? 'Try this in the editor.' : undefined}
        onChange={(event) => {
          if (!inert) onChange(event.target.value);
        }}
      />
      <button
        type="submit"
        className="demo-paste-button"
        aria-disabled={inert || undefined}
        title={inert ? 'Try this in the editor.' : undefined}
      >
        Create chart
      </button>
    </form>
  );
}
