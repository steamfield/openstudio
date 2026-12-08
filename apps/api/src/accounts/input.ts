/** Checks the name, email and password people type into the setup, invite and reset forms. */

/** Passwords need at least this many characters. */
export const MIN_PASSWORD_LENGTH = 12;

/** One form field a person must correct, with the sentence to show beside it. */
export class AccountInputError extends Error {
  override name = 'AccountInputError';
  constructor(
    readonly field: 'name' | 'email' | 'password' | 'workspace',
    message: string,
  ) {
    super(message);
  }
}

/**
 * Trims a display name.
 * @throws {AccountInputError} When it is empty or longer than 100 characters.
 */
export function checkName(_name: string): string {
  throw new Error('not implemented');
}

/**
 * Trims and lowercases an email address.
 * @throws {AccountInputError} When it is not shaped like an address.
 */
export function checkEmail(_email: string): string {
  throw new Error('not implemented');
}

/**
 * Returns the password unchanged.
 * @throws {AccountInputError} When it is shorter than MIN_PASSWORD_LENGTH or over 256 characters.
 */
export function checkPassword(_password: string): string {
  throw new Error('not implemented');
}
