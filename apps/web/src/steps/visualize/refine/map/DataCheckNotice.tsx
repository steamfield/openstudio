/**
 * A data check the Color section shows: core's sentence as written, under a short title, with the
 * check's fixes as buttons. The section handles two fixes: Go to Data and Use the median.
 */
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import type { JSX } from 'react';
import { useEditor } from '../../../../editor/EditorProvider';
import { Button, Notice } from '../../../../ui';
import { numberText } from './scale-wording';

/** Props for {@link DataCheckNotice}. */
export interface DataCheckNoticeProps {
  /** The check, from `useMapData`. */
  issue: MapDataIssue;
  /** The measure's median, which Use the median sets as the midpoint. */
  median?: number;
  /** Sets the midpoint to `median`. */
  onUseMedian?(median: number): void;
}

/** The notice titles, naming what is wrong in the section's words. */
const TITLES: Partial<Record<MapDataIssue['code'], string>> = {
  'value-is-text': 'Value read as text',
  'midpoint-outside-data': 'Midpoint outside the values',
};

/** A data check with its sentence and fix buttons. */
export function DataCheckNotice({ issue, median, onUseMedian }: DataCheckNoticeProps): JSX.Element {
  const { navigate } = useEditor();
  const actions = issue.fixes.flatMap((fix) => {
    if (fix.kind === 'go-to-data')
      return (
        <Button key="data" onPress={() => navigate({ name: 'data' })}>
          Go to Data
        </Button>
      );
    if (fix.kind === 'use-median' && median !== undefined && onUseMedian)
      return (
        <Button key="median" onPress={() => onUseMedian(median)}>
          {`Use the median, ${numberText(median)}`}
        </Button>
      );
    return [];
  });
  return (
    <Notice
      tone={issue.severity === 'blocks' ? 'danger' : 'warning'}
      title={TITLES[issue.code] ?? 'Check the data'}
      actions={actions.length ? actions : undefined}
    >
      {issue.message}
    </Notice>
  );
}
