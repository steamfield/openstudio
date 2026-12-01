import type { PaletteFlag } from '@openstudio/core/theme/checks';
import type { ReactNode } from 'react';
import { Field } from '../../ui';

export function PaletteChecks({
  index,
  flags,
  children,
}: {
  index: number;
  flags: PaletteFlag[];
  children: ReactNode;
}) {
  const help = flags.length
    ? flags.map((flag) => (
        <span
          key={`${flag.kind}-${flag.mode}-${flag.kind === 'similar' ? flag.partner : ''}`}
          className="block"
        >
          <span className="text-warning">
            {flag.kind === 'similar' ? 'Similar' : 'Low contrast'}
            {flag.mode ? ` in ${flag.mode} mode` : ''}
          </span>
          {flag.kind === 'similar'
            ? `: hard to tell from ${flag.partner + 1} with red-green color blindness.`
            : `, ${flag.ratio.toFixed(1)}:1 on the background. Fine for bars and areas, too faint for text.`}
        </span>
      ))
    : undefined;
  return (
    <div className="min-w-0 flex-1 [&>div]:grid-cols-[1rem_minmax(0,1fr)] [&>div]:gap-y-0 [&>div>p]:col-span-2 [&>div>p]:col-start-1 [&>div>p]:pb-1">
      <Field label={String(index + 1)} help={help}>
        {children}
      </Field>
    </div>
  );
}
