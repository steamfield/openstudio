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
    <div className="palette-checks">
      <Field label={String(index + 1)} layout="index" help={help}>
        {children}
      </Field>
    </div>
  );
}
