/** Shows design checks and the published-data sentence in the Publish inspector. */

import type { DesignDiagnostic, SpecPatch, TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { tableOf } from '../../core/spec-kind';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Section } from '../../ui';
import { checkContext } from './checks';
import { PublishedData } from './PublishedData';
import { useImageLinkCheck } from './useImageLinkCheck';

/** Props for {@link ChecksSection}. */
export interface ChecksSectionProps {
  /** The checks the preview reported. */
  diagnostics: DesignDiagnostic[];
  /** How many of them failed. */
  failedChecks: number;
  /** Opens the fix dialog for a check's patch. */
  onPreview(patch: SpecPatch): void;
}

/** Props for {@link CheckRow}. */
interface CheckRowProps {
  /** What the check found. */
  message: string;
  /** The check's severity and origin line. */
  context: string;
  /** The patch that fixes it, when it has one. */
  fix?: SpecPatch;
  /** Opens the fix dialog for `fix`. */
  onPreview?(patch: SpecPatch): void;
}

/** One check: its message, its context line and a Preview fix button when it has a fix. */
function CheckRow({ message, context, fix, onPreview }: CheckRowProps): JSX.Element {
  return (
    <li className="grid gap-0.5 border-t border-line py-2 first:border-t-0 first:pt-0">
      <p className="type-body text-ink">{message}</p>
      <div className="flex items-baseline gap-3">
        <span className="type-caption flex-1 text-muted">{context}</span>
        {fix && onPreview && (
          <Button variant="text" onPress={() => onPreview(fix)}>
            Preview fix
          </Button>
        )}
      </div>
    </li>
  );
}

/** The warnings for a table's image links that do not load, listed after the engine's checks. */
function ImageLinkChecks({ table }: { table: TableSpec }): JSX.Element | null {
  const messages = useImageLinkCheck(table);
  if (messages.length === 0) return null;
  return (
    <ul className="grid gap-0">
      {messages.map((message) => (
        <CheckRow key={message} message={message} context="warning · table" />
      ))}
    </ul>
  );
}

/** The checks section. */
export function ChecksSection({
  diagnostics,
  failedChecks,
  onPreview,
}: ChecksSectionProps): JSX.Element {
  const { spec } = useEditor();
  const table = tableOf(spec);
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
            {diagnostics.map((item, index) => (
              <CheckRow
                key={`${item.code}:${index}`}
                message={item.message}
                context={checkContext(item)}
                fix={item.fix}
                onPreview={onPreview}
              />
            ))}
          </ul>
        )}
        {table && <ImageLinkChecks table={table} />}
      </Section>
      <PublishedData />
    </section>
  );
}
