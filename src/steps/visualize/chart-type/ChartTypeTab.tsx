import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import type { SupportedSpec } from '../../../Preview';
import { CompositionFields } from './CompositionFields';
// On a case-insensitive disk './Gallery' resolves to gallery.ts first; the extension picks Gallery.tsx.
import { Gallery } from './Gallery.jsx';
import { Suggestions } from './Suggestions';

/**
 * Lane b. The Chart type tab, as the ChartType mock: from the top, the fields
 * block ({@link CompositionFields}, keyed by the data's columns and the chart
 * type as VisualizeStep.tsx:34-39 did), the question block and "Suggested for
 * your data" ({@link Suggestions}, which this tab wires to `questionChanged` and
 * `rolesChanged`), then the grouped {@link Gallery}. Edits go to `change`.
 */

/** Re-creates the composition control when the data's columns or the chart type change. */
function compositionKey(spec: SupportedSpec): string {
  return JSON.stringify([
    spec.data[0] && Object.keys(spec.data[0]),
    'type' in spec ? spec.type : spec.mark,
  ]);
}

/** The Chart type tab. */
export function ChartTypeTab(): JSX.Element {
  const { state, dispatch, spec, change } = useEditor();
  return (
    <div className="grid">
      <CompositionFields key={compositionKey(spec)} spec={spec} onChange={change} />
      <Suggestions
        spec={spec}
        question={state.question}
        roles={state.roles}
        onQuestionChange={(question) => dispatch({ type: 'questionChanged', question })}
        onRolesChange={(roles) => dispatch({ type: 'rolesChanged', roles })}
        onChange={change}
      />
      <Gallery spec={spec} onChange={change} />
    </div>
  );
}
