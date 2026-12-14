/** Fits refine above its fields with a single-line title beside the keyboard. */
import { compactSpec as compactChartSpec, compactTitle } from '../../../demo';
import { REFINE_PHONE_HEIGHT } from '../../../landing/refine';
import type { SupportedSpec } from '../../../lib/studio-demo';

/**
 * The main drawing can wrap its title. Keep it to one line when pinned over the keyboard.
 */
export function compactSpec(spec: SupportedSpec, height: number): SupportedSpec {
  const compact = compactChartSpec(spec, height);
  if ('type' in compact) return compact;
  if (height < REFINE_PHONE_HEIGHT)
    compact.chrome = { ...compact.chrome, title: compactTitle(compact.chrome?.title, 1) };
  const y = compact.encoding.y;
  if (y && 'field' in y) y.axis = { ...y.axis, titleAngle: 0, titleAnchor: 'end' };
  return compact;
}
