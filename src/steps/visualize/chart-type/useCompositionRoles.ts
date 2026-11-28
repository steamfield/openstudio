import { useEffect } from 'react';
import { useAuthoringDraft } from '../../../AuthoringDrafts';
import type { CompositionRoles } from '../../../composition';
import type { SupportedSpec } from '../../../Preview';
import { defaultRoles } from './gallery';
import { currentRoles, sameRoles } from './roles';

/**
 * Lane b. The roles draft {@link CompositionFields} and {@link Gallery} share.
 * The draft lives in `useAuthoringDraft('composition.roles')`, so unfinished
 * choices survive a tab switch and the phone sheet closing, beside the
 * `defaultRoles(spec)` it was made from under 'composition.rolesBasis'. When the
 * chart's own roles change, the draft gives way to them.
 */

/** The current roles for `spec` and a setter that records them as a draft. */
export function useCompositionRoles(
  spec: SupportedSpec,
): [CompositionRoles, (next: CompositionRoles) => void] {
  const basis = defaultRoles(spec);
  const [draft, setDraft] = useAuthoringDraft<CompositionRoles>('composition.roles', basis);
  const [draftBasis, setDraftBasis] = useAuthoringDraft<CompositionRoles>(
    'composition.rolesBasis',
    basis,
  );
  const isStale = !sameRoles(draftBasis, basis);

  useEffect(() => {
    if (!isStale) return;
    setDraft(basis);
    setDraftBasis(basis);
  });

  const setRoles = (next: CompositionRoles) => {
    setDraft(next);
    setDraftBasis(basis);
  };
  return [currentRoles(draft, draftBasis, basis), setRoles];
}
