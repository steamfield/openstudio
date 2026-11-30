import type { ReactNode } from 'react';
import { Button as AriaButton, Disclosure, DisclosurePanel, Heading } from 'react-aria-components';
import { classes } from './classes';
import { Icon } from './Icon';

/**
 * Section: the inspector disclosure, React Aria's Disclosure on a `line`
 * hairline with a 32px head (44px on touch), a caret that rotates and an
 * optional muted summary on the right.
 */

/** Props for {@link Section}. @throws Never. */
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

const HEAD_CLASSES =
  'type-label-strong flex h-8 w-full cursor-pointer items-center gap-2 px-3 text-left text-ink ' +
  'pointer-coarse:h-control data-hovered:bg-panel ' +
  'data-focus-visible:focus-ring-inset';

function SectionHead({
  title,
  meta,
  isExpanded,
}: Pick<SectionProps, 'title' | 'meta'> & {
  isExpanded: boolean;
}) {
  return (
    <Heading>
      <AriaButton slot="trigger" className={HEAD_CLASSES}>
        <span
          className={classes(
            'text-muted transition-transform duration-fast ease-out',
            isExpanded && 'rotate-90',
          )}
        >
          <Icon name="caret-right" />
        </span>
        {title}
        {meta && <span className="type-caption ml-auto text-muted">{meta}</span>}
      </AriaButton>
    </Heading>
  );
}

/** A collapsible inspector section; its head is a button with `aria-expanded`. @throws Never. */
export function Section({ title, meta, defaultExpanded = true, children }: SectionProps) {
  return (
    <Disclosure
      defaultExpanded={defaultExpanded}
      className="group border-t border-line first:border-t-0"
    >
      {({ isExpanded }) => (
        <>
          <SectionHead title={title} meta={meta} isExpanded={isExpanded} />
          <DisclosurePanel>
            <div className="grid gap-2 px-3 pt-1 pb-3">{children}</div>
          </DisclosurePanel>
        </>
      )}
    </Disclosure>
  );
}
