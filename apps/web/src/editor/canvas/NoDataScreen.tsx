import type { JSX } from 'react';
import { Button } from '../../ui';
import { useEditor } from '../EditorProvider';
import { selectActionVariant } from '../state/selectors';

/** The no-data paper. */
export function NoDataScreen(): JSX.Element {
  const { navigate, primaryAction } = useEditor();
  return (
    <div className="flex min-h-75 flex-col items-start justify-center gap-3 p-8">
      <h2 className="type-headline-small text-ink">Waiting for data</h2>
      <p className="type-body-large max-w-measure text-ink-2">
        Go to Data to continue setup, paste a table or import a file.
      </p>
      <Button
        variant={selectActionVariant(primaryAction, 'goToData')}
        onPress={() => navigate({ name: 'data' })}
      >
        Go to Data
      </Button>
    </div>
  );
}
