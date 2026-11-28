/** The Chart type tab's notice, field roles, suggestions and gallery. */
import type { JSX } from 'react';
import type { SupportedSpec } from '../../../core/spec-kind';
import { useEditor } from '../../../editor/EditorProvider';
import { CompositionFields } from './CompositionFields';
import { CustomChartNotice } from './CustomChartNotice';
import { Suggestions } from './Suggestions';
import { Gallery } from './TypeGallery';

function compositionKey(spec: SupportedSpec): string {
  return JSON.stringify([
    spec.data[0] && Object.keys(spec.data[0]),
    'type' in spec ? spec.type : spec.mark,
  ]);
}

/** The Chart type tab. */
export function ChartTypeTab(): JSX.Element {
  const { spec } = useEditor();
  return (
    <div className="grid">
      <CustomChartNotice />
      <CompositionFields key={compositionKey(spec)} />
      <Suggestions />
      <Gallery />
    </div>
  );
}
