/** The `#/new` screen: the authoring steps above the shared chart intake. */

import { ChartIntake } from './ChartIntake';
import { NewChartTopBar } from './NewChartTopBar';

/** Starts a new chart from the library, filed in `projectId` when New chart came from a project. */
export function NewChartScreen({ projectId }: { projectId?: string } = {}) {
  return (
    <>
      <NewChartTopBar projectId={projectId} />
      <main className="mx-auto grid w-full min-w-0 max-w-276 gap-8 px-4 py-10 sm:px-8">
        <ChartIntake projectId={projectId} />
      </main>
    </>
  );
}
