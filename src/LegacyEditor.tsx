import './studio.css';
import { RecoveryBoundary } from './RecoveryBoundary';
import { Workbench } from './Workbench';

/**
 * The prototype editor with its global stylesheet. It loads as its own chunk so
 * `studio.css` never reaches the specimen page.
 */
export default function LegacyEditor() {
  return (
    <RecoveryBoundary>
      {(restoreDraft) => <Workbench restoreDraft={restoreDraft} />}
    </RecoveryBoundary>
  );
}
