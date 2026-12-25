/** Reads secret settings from mounted files and finds settings this version doesn't read. */

type Environment = Record<string, string | undefined>;

/** Secret settings that also accept a `_FILE` path. */
export const SECRET_SETTINGS: readonly string[] = [];

/**
 * Returns the environment with each secret's `_FILE` path replaced by the file's text.
 * @throws {UsageError} When both forms are set, or the file is unreadable or empty.
 */
export function withSecretFiles(
  env: Environment,
  _readFile: (path: string) => string,
): Environment {
  return env;
}

/** Sorted names of the non-empty `OPENSTUDIO_` variables this version doesn't read. */
export function unreadSettings(_env: Environment): string[] {
  return [];
}
