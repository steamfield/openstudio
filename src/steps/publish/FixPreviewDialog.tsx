import type { SpecPatch } from '@opendata-ai/openchart-core';
import { applySpecPatch } from '@opendata-ai/openchart-engine';
import { type JSX, useMemo } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { isSupported, Preview, type SupportedSpec } from '../../Preview';
import { Button, Dialog, Notice } from '../../ui';

/**
 * The fix dialog: shows the document before and after a check's suggested
 * improvement, and applies it only when the author confirms.
 */

const STALE_FIX_MESSAGE = 'The document changed. Close this preview and run the review again.';

function ignoreChange(): void {}

/**
 * The spec with `patch` applied, or null when the patch no longer applies to
 * `spec` or yields a spec the editor cannot show.
 */
function proposeSpec(spec: SupportedSpec, patch: SpecPatch | null): SupportedSpec | null {
  if (!patch) return null;
  try {
    const next = applySpecPatch(spec, patch).spec;
    return isSupported(next) ? next : null;
  } catch {
    // A patch that no longer fits the document is shown as a stale fix, not an error.
    return null;
  }
}

/** Props for {@link StaticPreview}. */
interface StaticPreviewProps {
  /** The heading over the preview, "Before" or "After". */
  heading: string;
  /** The spec to draw, without its entrance animation. */
  spec: SupportedSpec;
}

/** A read-only chart under a heading. */
function StaticPreview({ heading, spec }: StaticPreviewProps): JSX.Element {
  return (
    <section className="grid gap-2">
      <h3 className="type-label-strong m-0 text-ink">{heading}</h3>
      <div data-legacy>
        <Preview
          spec={{ ...spec, animation: false }}
          replay={0}
          onChange={ignoreChange}
          onInspect={ignoreChange}
        />
      </div>
    </section>
  );
}

/** Dialog "Review the improvement", open while the editor's dialog is `fix`. */
export function FixPreviewDialog(): JSX.Element {
  const { state, dispatch, spec, change } = useEditor();
  const proposed = useMemo(() => proposeSpec(spec, state.patch), [spec, state.patch]);

  function applyImprovement() {
    if (!proposed) return;
    change(proposed);
    dispatch({ type: 'dialogClosed' });
  }

  return (
    <Dialog
      title="Review the improvement"
      isOpen={state.dialog === 'fix'}
      onOpenChange={(isOpen) => {
        if (!isOpen) dispatch({ type: 'dialogClosed' });
      }}
      actions={
        proposed && (
          <Button variant="primary" onPress={applyImprovement}>
            Apply improvement
          </Button>
        )
      }
    >
      <p className="m-0">
        {state.patch?.label}. Nothing changes until you apply it. Undo restores the previous
        document.
      </p>
      {proposed ? (
        <>
          <StaticPreview heading="Before" spec={spec} />
          <StaticPreview heading="After" spec={proposed} />
        </>
      ) : (
        <Notice tone="danger" title={STALE_FIX_MESSAGE} />
      )}
    </Dialog>
  );
}
