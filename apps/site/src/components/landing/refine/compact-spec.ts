/** Fits refine above its fields with a single-line title beside the keyboard. */
import { compactSpec as compactChartSpec, compactTitle, legendForEndLabels } from '../../../demo';
import { REFINE_PHONE_HEIGHT } from '../../../landing/refine';
import type { SupportedSpec } from '../../../lib/studio-demo';

/**
 * The main drawing can wrap its title. Keep it to one line when pinned over the keyboard.
 */
export function compactSpec(
  spec: SupportedSpec,
  height: number,
  layout: 'phone' | 'tablet',
): SupportedSpec {
  const compact = compactChartSpec(spec, height);
  if ('type' in compact) return compact;
  const pinned = height < REFINE_PHONE_HEIGHT;
  if (pinned) {
    compact.chrome = { ...compact.chrome, title: compactTitle(compact.chrome?.title, 1) };
    // OpenChart's 13px ticks leave no room for the title at the 200px keyboard floor, and it
    // drops the title to keep the plot.
    compact.theme = {
      ...compact.theme,
      fonts: { ...compact.theme?.fonts, sizes: { ...compact.theme?.fonts?.sizes, axisTick: 12 } },
    };
  }
  const y = compact.encoding.y;
  if (y && 'field' in y) {
    y.axis = { ...y.axis, titleAngle: 0, titleAnchor: 'end' };
    // Leave room for both the legend and title at the 200px keyboard floor.
    if (pinned && layout === 'phone') y.axis.titlePadding = 4;
  }
  return layout === 'phone' ? legendForEndLabels(compact) : compact;
}
