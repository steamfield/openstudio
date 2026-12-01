/** Previews a check's suggested improvement before applying it to the project. */

import type { SpecPatch } from '@opendata-ai/openchart-core';
import { applyPublishFix } from '@openstudio/core/operations/publish';
import { OperationRefusedError } from '@openstudio/core/operations/types';
import { staticPreviewSpec } from '@openstudio/core/preview-spec';
import { darkModeOf } from '@openstudio/core/theme/dark-mode';
import type { DarkModeSetting } from '@openstudio/core/theme/types';
import { type JSX, useMemo, useState } from 'react';
import { Preview, type SupportedSpec } from '../../editor/canvas/Preview';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Dialog, Notice } from '../../ui';

function ignoreChange(): void {}

/**
 * The proposed spec or the reason the checks preview cannot show it.
 * @throws When patching fails with an unexpected error.
 */
function proposeSpec(spec: SupportedSpec, patch: SpecPatch | null) {
  if (!patch) return null;
  try {
    return { spec: applyPublishFix(spec, patch) };
  } catch (error) {
    if (!(error instanceof OperationRefusedError)) throw error;
    return { message: error.message };
  }
}

/** Props for {@link StaticPreview}. */
interface StaticPreviewProps {
  /** The heading over the preview, "Before" or "After". */
  heading: string;
  /** The spec to draw, without its entrance animation. */
  spec: SupportedSpec;
  darkMode: DarkModeSetting;
}

/** A read-only chart under a heading. */
function StaticPreview({ heading, spec, darkMode }: StaticPreviewProps): JSX.Element {
  return (
    <section className="grid gap-2">
      <h3 className="type-label-strong text-ink">{heading}</h3>
      <Preview
        darkMode={darkMode}
        spec={staticPreviewSpec(spec)}
        replay={0}
        onInspect={ignoreChange}
      />
    </section>
  );
}

/** Dialog "Review the improvement", open while the editor's dialog is `fix`. */
export function FixPreviewDialog(): JSX.Element {
  const { state, dispatch, spec, applyInDialog } = useEditor();
  const { patch } = state;
  const preview = useMemo(() => proposeSpec(spec, patch), [spec, patch]);
  const [applyError, setApplyError] = useState<string | null>(null);
  const error = applyError ?? preview?.message;

  function closeDialog() {
    setApplyError(null);
    dispatch({ type: 'dialogClosed' });
  }

  function applyImprovement() {
    if (!patch) return;
    const result = applyInDialog({ name: 'publish.applyFix', input: { patch } });
    if (result.ok) closeDialog();
    else setApplyError(result.message);
  }

  return (
    <Dialog
      title="Review the improvement"
      isOpen={state.dialog === 'fix'}
      onOpenChange={(isOpen) => {
        if (!isOpen) closeDialog();
      }}
      actions={
        preview?.spec && (
          <Button variant="primary" onPress={applyImprovement}>
            Apply improvement
          </Button>
        )
      }
    >
      <p>
        {patch?.label}. Nothing changes until you apply it. Undo restores the previous document.
      </p>
      {preview?.spec && (
        <>
          <StaticPreview
            darkMode={darkModeOf(state.history.present)}
            heading="Before"
            spec={spec}
          />
          <StaticPreview
            darkMode={darkModeOf(state.history.present)}
            heading="After"
            spec={preview.spec}
          />
        </>
      )}
      {error && <Notice tone="danger" title={error} />}
    </Dialog>
  );
}
