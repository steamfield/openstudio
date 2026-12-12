import { builtInTheme } from '../../src/theme/built-in';

/** Reads the named production sample, failing at setup if it was removed. */
export function requiredTheme(id: string) {
  const theme = builtInTheme(id);
  if (!theme) throw new Error(`Missing built-in ${id}`);
  return theme;
}
