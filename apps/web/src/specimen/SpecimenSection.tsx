import { type ReactNode, useId } from 'react';

/** Props for {@link SpecimenSection}. */
export interface SpecimenSectionProps {
  /** The component's name: the heading and the region's accessible name. */
  title: string;
  /** The component in its states. */
  children: ReactNode;
}

/** One component's block on the specimen page: a region named after the component. */
export function SpecimenSection({ title, children }: SpecimenSectionProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-3 border-t border-line py-6">
      <h2 id={id} className="type-heading text-ink">
        {title}
      </h2>
      <div className="grid max-w-inspector gap-3">{children}</div>
    </section>
  );
}

/** Props for {@link Echo}. */
export interface EchoProps {
  /** What the echo reports; its accessible name is this followed by " value". */
  name: string;
  /** The current value as text. */
  value: string;
}

/** A visible readout of a control's current value, so tests can assert on state. */
export function Echo({ name, value }: EchoProps) {
  return (
    <p className="type-caption text-muted">
      {name}:{' '}
      <output aria-label={`${name} value`} className="type-data text-ink">
        {value}
      </output>
    </p>
  );
}
