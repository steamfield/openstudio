import type { VizSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import type { SupportedSpec } from '../../../Preview';

/**
 * Lane e. Section "Text". Ports Inspector.tsx:155-196 with the new labels.
 *
 * Contract: DraftTextField "Title" (single line), "Description" (rows 2, the
 * subtitle), "Notes" (rows 2, the footer) and "Source", in that order. Each
 * commits on blur only when changed, as one edit, and keeps the object form of a
 * chrome value (`{ ...value, text }`, :184-187).
 */

/** Props for {@link TextSection}. */
export interface TextSectionProps {
  /** The current document's visualization. */
  spec: SupportedSpec;
  /** Commits the edited chrome. */
  onChange(spec: VizSpec): void;
}

/** The text section. */
export function TextSection({ spec, onChange }: TextSectionProps): JSX.Element {
  void spec;
  void onChange;
  return <div data-stub="TextSection" />;
}
