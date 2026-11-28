import type { ReactNode } from 'react';

/**
 * Section: the inspector disclosure, React Aria's Disclosure on a `line`
 * hairline with a 32px head (44px on touch), a caret that rotates and an
 * optional muted summary on the right.
 */

/** Props for {@link Section}. */
export interface SectionProps {
  /** The head's text, the name of what is inside, such as "Vertical axis". */
  title: string;
  /** A short muted summary at the head's right, such as "Data order". */
  meta?: string;
  /** Whether the section starts open. Defaults to true. */
  defaultExpanded?: boolean;
  /** The section body, usually {@link Field} rows. Hidden while collapsed. */
  children: ReactNode;
}

/** A collapsible inspector section; its head is a button with `aria-expanded`. */
export function Section(_props: SectionProps) {
  return <span data-stub="Section" />;
}
