/** Imitates the inspector shell in apps/web/src/ui/Section.tsx. */
import type { ReactNode } from 'react';

export type InspectorPanelProps = {
  title: string;
  children: ReactNode;
  inert?: boolean;
};

export function InspectorPanel({ title, children, inert }: InspectorPanelProps) {
  return (
    <fieldset
      className="demo-panel"
      aria-label={title}
      aria-disabled={inert || undefined}
      title={inert ? 'Try this in the editor.' : undefined}
    >
      {children}
    </fieldset>
  );
}
