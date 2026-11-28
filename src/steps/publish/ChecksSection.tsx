/** Shows design checks and the published-data sentence in the Publish inspector. */

import type { DesignDiagnostic, SpecPatch } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { Button, Section } from '../../ui';
import { checkContext } from './checks';
import { PublishedData } from './PublishedData';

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
        <p className="type-caption text-muted">
          Checks explain measurable issues. They never rewrite your finding.
        </p>
        {diagnostics.length === 0 ? (
          <p className="type-body text-ink-2">
            No issues found by the available checks. Review the chart with your readers before
            publishing.
          </p>
        ) : (
          <ul className="grid gap-0">
            {diagnostics.map((item, index) => {
              const { fix } = item;
              return (
                <li
                  key={`${item.code}:${index}`}
                  className="grid gap-0.5 border-t border-line py-2 first:border-t-0 first:pt-0"
                >
                  <p className="type-body text-ink">{item.message}</p>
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
      <PublishedData />
    </section>
  );
}
