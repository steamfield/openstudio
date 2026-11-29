/** The Data step's source and prepared grids, recipe and samples. */

import type { JSX } from 'react';
import { dataStepsView } from '../../core/recipe/data-steps';
import { useEditor } from '../../editor/EditorProvider';
import { Section } from '../../ui';
import { StepFooter } from '../StepFooter';
import { ColumnNotices } from './ColumnNotices';
import { DataGrid } from './DataGrid';
import { DataToolbar } from './DataToolbar';
import { PreparedRows } from './PreparedRows';
import { recipeMeta } from './preparation';
import { Recipe } from './Recipe';
import { SampleList } from './SampleList';
import { usePasteData } from './usePasteData';

/** The Data step's toolbar, column notices and grid beside its recipe, samples and step footer; a paste outside a cell opens the import. */
export function DataStep(): JSX.Element {
  const { state, spec } = useEditor();
  const project = state.history.present;
  const managedInColumns = project.recipe.some((step) => step.owner === 'columns');
  usePasteData();

  return (
    <div className="grid min-w-0 grid-cols-1 lg:grid-cols-desk">
      <div className="min-w-0">
        <DataToolbar />
        {state.dataView === 'source' ? (
          <>
            <ColumnNotices />
            <DataGrid />
          </>
        ) : (
          <PreparedRows spec={spec} />
        )}
      </div>
      <aside
        aria-label="Recipe and samples"
        className="flex min-w-0 flex-col border-t border-line-strong lg:border-t-0 lg:border-l"
      >
        <div className="grow">
          <Section
            title="Recipe"
            meta={recipeMeta(dataStepsView(project.recipe), managedInColumns)}
          >
            <Recipe />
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
