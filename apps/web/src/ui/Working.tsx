/** A live status for a wait, shared by search, lazy surfaces and chat. */

/** Props for {@link Working}. */
export interface WorkingProps {
  label: string;
  /** False uses plain text inside a caller's live region, so the wait is announced once. */
  live?: boolean;
}

/** Three square dots that pulse in turn, then what is happening. */
export function Working({ label, live = true }: WorkingProps) {
  const Tag = live ? 'output' : 'div';
  return (
    <Tag
      aria-label={live ? label : undefined}
      className="type-caption flex items-center gap-2 text-muted"
    >
      <span aria-hidden="true" className="flex gap-1">
        <span className="pulse-dot size-1 bg-current" />
        <span className="pulse-dot size-1 bg-current" />
        <span className="pulse-dot size-1 bg-current" />
      </span>
      {label}
    </Tag>
  );
}
