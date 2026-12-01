/** Files whose names cannot be opened as charts, reported by the folder store. */
import type { ChartStore } from '@openstudio/library/types';
import { useChartStore } from '../app/StoreProvider';
import { storeWords } from '../charts/store-words';
import { Notice } from '../ui';

function hasFolderProblems(
  store: ChartStore,
): store is ChartStore & { folderProblems(): string[] } {
  return 'folderProblems' in store && typeof store.folderProblems === 'function';
}

/** Lists the names the last successful library read refused, with the rename step. */
export function FolderProblemsNotice() {
  const { store, location } = useChartStore();
  if (!hasFolderProblems(store)) return null;
  const names = store.folderProblems();
  if (names.length === 0) return null;
  const words = storeWords(location).folderProblems(names);
  return (
    <Notice tone="warning" title={words.title}>
      <p>{words.body}</p>
      <ul aria-label="Files not opened" className="mt-2 grid gap-0.5 type-data">
        {words.names.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
    </Notice>
  );
}
