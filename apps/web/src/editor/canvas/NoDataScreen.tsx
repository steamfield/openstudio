import type { JSX } from 'react';
import { Button } from '../../ui';
import { useEditor } from '../EditorProvider';
import { selectActionVariant, selectNoDataWords } from '../state/selectors';

/** The no-data paper. */
export function NoDataScreen(): JSX.Element {
  const { navigate, primaryAction, state } = useEditor();
  const { title, body } = selectNoDataWords(state.history.present);
  return (
    <div className="flex min-h-75 flex-col items-start justify-center gap-3 p-8">
      <h2 className="type-headline-small text-ink">{title}</h2>
      <p className="type-body-large max-w-measure text-ink-2">{body}</p>
      <Button
        variant={selectActionVariant(primaryAction, 'goToData')}
        onPress={() => navigate({ name: 'data' })}
      >
        Go to Data
      </Button>
    </div>
  );
}
