/** The canvas surface for repeat recovery in an opened chart. */

import { repeatedObservations } from '@openstudio/core/composition';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { type JSX, useMemo, useState } from 'react';
import { Notice } from '../../ui';
import { useEditor } from '../EditorProvider';
import { RepeatFixes } from '../RepeatFixes';

/** Leaves transform failures to the canvas's render-error notice. */
function canvasRepeats(spec: SupportedSpec) {
  try {
    return repeatedObservations(spec);
  } catch {
    // The preview reports the transform failure on its own surface.
    return undefined;
  }
}

/**
 * Offers fixes above the paper for repeats already present in a saved chart.
 * @throws Never.
 */
export function RepeatsBanner(): JSX.Element | null {
  const { state } = useEditor();
  const { spec } = state.history.present;
  const repeats = useMemo(() => canvasRepeats(spec), [spec]);
  const [refusal, setRefusal] = useState<{
    spec: SupportedSpec;
    message: string;
    attempt: number;
  } | null>(null);
  if (refusal && refusal.spec !== spec) setRefusal(null);
  if (!repeats) return null;
  const current = refusal?.spec === spec ? refusal : null;
  return (
    <Notice
      key={current?.attempt ?? 0}
      tone={current ? 'danger' : 'warning'}
      title={current?.message ?? repeats.message}
      actions={
        <RepeatFixes
          error={repeats}
          onRefused={(message) =>
            setRefusal((previous) => ({ spec, message, attempt: (previous?.attempt ?? 0) + 1 }))
          }
        />
      }
    />
  );
}
