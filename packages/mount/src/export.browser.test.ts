/** A mounted drawing may refer to a page color that standalone files cannot use. */
import { ProjectFormatError } from '@openstudio/core/errors';
import { expect, test } from 'vitest';
import { bars, map, mount, table } from './mount.test-support';

test.each([
  ['chart', bars],
  ['table', table],
  ['map', map],
] as const)('%s export names a missing page color as a correctable input', async (_, spec) => {
  const { mounted } = mount({ ...spec, theme: { colors: { background: 'var(--brand)' } } });
  await mounted.whenDrawn();
  const output = mounted.export({ format: 'svg', scale: 1 });
  await expect(output).rejects.toBeInstanceOf(ProjectFormatError);
  await expect(output).rejects.toThrow(
    'Static rendering cannot resolve /theme/colors/background ("var(--brand)"): a standalone file has no page CSS. Use a concrete color, a fallback such as var(--brand, #1b7fa3), or a theme role such as var(--oc-text).',
  );
});
