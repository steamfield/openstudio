import type { JSX } from 'react';
import { CompositionControl } from '../../../ChartControls';
import { useEditor } from '../../../editor/EditorProvider';
import { RecommendationInspector } from '../../../Inspector';
import type { SupportedSpec } from '../../../Preview';

/**
 * Lane b. The Chart type tab, as the ChartType mock: from the top, the fields
 * block ({@link CompositionFields}, keyed by the data's columns and the chart
 * type as VisualizeStep.tsx:34-39 did), the question block and "Suggested for
 * your data" ({@link Suggestions}, which this tab wires to `questionChanged` and
 * `rolesChanged`), then the grouped {@link Gallery}. Edits go to `change`.
 *
 * Interim: the legacy RecommendationInspector and CompositionControl inside
 * `data-legacy`.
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
    <div data-legacy>
      <RecommendationInspector
        spec={spec}
        onChange={change}
        question={state.question}
        setQuestion={(question) => dispatch({ type: 'questionChanged', question })}
        roles={state.roles}
        setRoles={(roles) => dispatch({ type: 'rolesChanged', roles })}
      />
      <div className="studio-inspector-content">
        <CompositionControl key={compositionKey(spec)} spec={spec} onChange={change} />
      </div>
    </div>
  );
}
