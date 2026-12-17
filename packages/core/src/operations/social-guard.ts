/**
 * The rules every operation result meets about size layouts: a `social.*` operation writes
 * nothing but `socialLayouts`, and any other operation that would lose a saved choice is refused
 * with the resets that make it safe.
 */

import type { StudioProject } from '../project';
import { type SocialLayout, socialLosses } from '../social-layout';
import { type OperationCall, OperationRefusedError } from './types';

const DOCUMENT_AREA = 'document';
const SOCIAL_AREA = 'social.';
const SOCIAL_FIELD = 'socialLayouts';

/** The names of `losses`' targets as a sentence lists them: “A”, “A and B”, “A, B and C”. */
function targetNames(losses: readonly SocialLayout[]): string {
  const names = losses.map(({ target }) => `“${target.name}”`);
  const last = names.pop();
  return names.length ? `${names.join(', ')} and ${last}` : (last ?? '');
}

/**
 * A change to the shared chart that would drop saved size choices. `losses` holds exactly what
 * would be lost, as `socialLosses` reports it; `socialResets(losses)` gives the calls that clear it.
 */
export class SocialLossError extends OperationRefusedError {
  override name = 'SocialLossError';
  readonly losses: SocialLayout[];

  constructor(losses: SocialLayout[]) {
    super(
      `This change would remove saved positions on ${targetNames(losses)}. Reset them first, then try again.`,
    );
    this.losses = losses;
  }
}

/**
 * The `social.reset` calls that clear `losses`, one per lost note and one per lost legend, in
 * `losses` order. Run them before the change, in one batch with it, so the change then loses
 * nothing and one undo restores both.
 */
export function socialResets(losses: readonly SocialLayout[]): OperationCall[] {
  return losses.flatMap(({ target, noteOffsets, legendPosition }) => [
    ...(noteOffsets ?? []).map(({ annotationId }) => ({
      name: 'social.reset' as const,
      input: { targetId: target.id, field: 'note', annotationId },
    })),
    ...(legendPosition === undefined
      ? []
      : [{ name: 'social.reset' as const, input: { targetId: target.id, field: 'legend' } }]),
  ]);
}

/**
 * Checks one operation's result against the size layout rules.
 * @throws {Error} When a `social.*` operation changed a field other than `socialLayouts`, which is
 * a bug in that operation.
 * @throws {SocialLossError} When any other operation would lose a saved size choice.
 */
export function checkSocialChange(name: string, before: StudioProject, after: StudioProject): void {
  if (name.startsWith(SOCIAL_AREA)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    keys.delete(SOCIAL_FIELD);
    const changed = [...keys].filter(
      (key) => before[key as keyof StudioProject] !== after[key as keyof StudioProject],
    );
    if (changed.length)
      throw new Error(
        `${name} changed ${changed.join(', ')}; size operations write only socialLayouts.`,
      );
    return;
  }
  const losses = socialLosses(
    before,
    after,
    name === `${DOCUMENT_AREA}.replaceSpec` || name === 'chartType.choose',
  );
  if (losses.length) throw new SocialLossError(losses);
}
