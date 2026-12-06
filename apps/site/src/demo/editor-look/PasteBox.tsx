/** Imitates apps/web/src/library/ImportBox.tsx. */
import { type Ref, useId } from 'react';

import './editor-look.css';

export type PasteBoxProps = {
  label?: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit?: (value: string) => void;
  labelClassName?: string;
  textareaClassName?: string;
  textareaRef?: Ref<HTMLTextAreaElement>;
  inert?: boolean;
};

export function PasteBox({
  label = 'Your data',
  placeholder,
  value,
  onChange,
  onSubmit,
  labelClassName = 'demo-paste-label',
  textareaClassName = 'demo-paste-box',
  textareaRef,
  inert,
}: PasteBoxProps) {
  const id = useId();
  return (
    <form
      className="demo-paste"
      onSubmit={(event) => {
        event.preventDefault();
        if (!inert) onSubmit?.(value);
      }}
    >
      <label className={labelClassName} htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        ref={textareaRef}
        className={textareaClassName}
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
      {onSubmit ? (
        <button
          type="submit"
          className="demo-paste-button"
          aria-disabled={inert || undefined}
          title={inert ? 'Try this in the editor.' : undefined}
        >
          Create chart
        </button>
      ) : null}
    </form>
  );
}
