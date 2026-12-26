/**
 * The line that puts this chart on a page of the site whose repository holds the folder. The
 * folder's `openstudio.json` writes the line, so without one there is nothing to show.
 */
import { PLACE_ID } from '@openstudio/library/folder-settings';
import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { useFolderSettings } from '../../store/folder-settings';
import { CodeBlock, Section } from '../../ui';

/** The folder's line with this chart's id in it, or nothing when the folder has no line. */
export function PlaceSection(): JSX.Element | null {
  const { chartId } = useEditor();
  const { place } = useFolderSettings().settings;
  if (place === undefined) return null;
  return (
    <Section title="For your page">
      <p className="type-body text-ink-2">
        Paste this line where the chart goes. Your site draws the chart as last saved.
      </p>
      <CodeBlock title="Page line" code={place.replaceAll(PLACE_ID, chartId)} />
    </Section>
  );
}
