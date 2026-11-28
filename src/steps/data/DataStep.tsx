import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Section } from '../../ui';
import { StepFooter } from '../StepFooter';
import { DataGrid } from './DataGrid';
import { DataToolbar } from './DataToolbar';
import { PreparedRows } from './PreparedRows';
import { recipeMeta } from './preparation';
import { Recipe } from './Recipe';
import { SampleList } from './SampleList';

/** The Data step's toolbar and grid beside its recipe, samples and step footer. */
export function DataStep(): JSX.Element {
  const { state, spec, prepare, editSource } = useEditor();
  const project = state.history.present;

  return (
    <div className="grid min-w-0 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_var(--spacing-inspector)]">
      <div className="min-w-0">
        <DataToolbar />
        {state.dataView === 'source' ? (
          <DataGrid data={project.source} fields={project.sourceFields} onChange={editSource} />
        ) : (
          <PreparedRows spec={spec} />
        )}
      </div>
      <aside
        aria-label="Recipe and samples"
        className="flex min-w-0 flex-col border-t border-line-strong lg:border-t-0 lg:border-l"
      >
        <div className="grow">
          <Section title="Recipe" meta={recipeMeta(project.preparation)}>
            <Recipe key={JSON.stringify(project.preparation)} project={project} onApply={prepare} />
          </Section>
          <Section title="Samples">
            <SampleList />
          </Section>
        </div>
        <StepFooter />
      </aside>
    </div>
  );
}
