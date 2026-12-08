/** Arranges System facts beside their section heading and help. */
import type { ReactNode } from 'react';

/** Keeps long values inside the section's right column. */
export function SystemSection({
  title,
  help,
  children,
}: {
  title: string;
  help?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="grid grid-cols-3 gap-8 border-line border-b py-5">
      <div className="min-w-0">
        <h2 className="type-heading text-ink">{title}</h2>
        {help && <p className="type-caption mt-2 text-muted">{help}</p>}
      </div>
      <div className="type-body col-span-2 grid min-w-0 content-start gap-3 break-words text-ink-2">
        {children}
      </div>
    </section>
  );
}
