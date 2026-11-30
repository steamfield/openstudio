/** A class name, or a falsy value that {@link classes} leaves out. */
export type ClassValue = string | false | null | undefined;

/**
 * Join the truthy class names with single spaces, for conditional styling in the
 * primitives: `classes('h-control', isWide && 'w-full')`. Class strings shared
 * across files are `@utility` recipes in `src/styles/app.css`, not constants here.
 */
export function classes(...names: ClassValue[]): string {
  return names.filter(Boolean).join(' ');
}
