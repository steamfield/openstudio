import type { DesignDiagnostic, SpecPatch } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { Button, Section } from '../../ui';
import { checkContext } from './checks';

/**
 * The Publish aside's checks list: `<section aria-label="Checks">` around
 * Section "Checks" with the meta "N open", a help line, then one item per check
 * (message, muted context line, and "Preview fix" when the check has a fix),
 * separated by `line` rules. Without checks it shows the empty copy.
 */

/** Props for {@link ChecksSection}. */
export interface ChecksSectionProps {
  /** The checks the preview reported. */
  diagnostics: DesignDiagnostic[];
  /** How many of them failed. */
  failedChecks: number;
  /** Opens the fix dialog for a check's patch. */
  onPreview(patch: SpecPatch): void;
}

/** The checks section. */
export function ChecksSection({
  diagnostics,
  failedChecks,
  onPreview,
}: ChecksSectionProps): JSX.Element {
  return (
    <section aria-label="Checks">
      <Section title="Checks" meta={`${failedChecks} open`}>
        <p className="type-caption m-0 text-muted">
          Checks explain measurable issues. They never rewrite your finding.
        </p>
        {diagnostics.length === 0 ? (
          <p className="type-body m-0 text-ink-2">
            No issues found by the available checks. Review the chart with your readers before
            publishing.
          </p>
        ) : (
          <ul className="m-0 grid list-none gap-0 p-0">
            {diagnostics.map((item, index) => {
              const { fix } = item;
              return (
                <li
                  key={`${item.code}:${index}`}
                  className="grid gap-0.5 border-t border-line py-2 first:border-t-0 first:pt-0"
                >
                  <p className="type-body m-0 text-ink">{item.message}</p>
                  {/* The line break keeps the message and context apart in the item's text content. */}
                  {'\n'}
                  <div className="flex items-baseline gap-3">
                    <span className="type-caption flex-1 text-muted">{checkContext(item)}</span>
                    {fix && (
                      <Button variant="text" onPress={() => onPreview(fix)}>
                        Preview fix
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </section>
  );
}
