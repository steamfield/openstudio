import { RecoveryBoundary } from './RecoveryBoundary';
import studioCss from './studio.css?inline';
import { Workbench } from './Workbench';

/**
 * The prototype editor with its global stylesheet. The stylesheet is inlined and
 * rendered only while the editor is mounted, so `studio.css` never reaches the
 * specimen page and the editor still renders on first paint, as it did before.
 */
export default function LegacyEditor() {
  return (
    <>
      <style>{studioCss}</style>
      <RecoveryBoundary>
        {(restoreDraft) => <Workbench restoreDraft={restoreDraft} />}
      </RecoveryBoundary>
    </>
  );
}
