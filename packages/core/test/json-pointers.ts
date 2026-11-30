/** Compares authored JSON and checks operation edit boundaries. */
function plain(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function changed(before: unknown, after: unknown, path: string): string[] {
  if ((plain(before) || before === undefined) && (plain(after) || after === undefined)) {
    const left = before ?? {};
    const right = after ?? {};
    return [...new Set([...Object.keys(left), ...Object.keys(right)])].flatMap((key) =>
      changed(left[key], right[key], `${path}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`),
    );
  }
  return JSON.stringify(before) === JSON.stringify(after) ? [] : [path];
}

/** Returns changed RFC 6901 pointers; arrays are compared whole. @throws {TypeError} For values JSON cannot serialize. */
export function changedPointers(before: unknown, after: unknown): string[] {
  return changed(before, after, '');
}

/** Whether a pointer equals or descends from an allowed touch. @throws Never. */
export function isTouched(pointer: string, touches: readonly string[]): boolean {
  return touches.some((touch) => pointer === touch || pointer.startsWith(`${touch}/`));
}
