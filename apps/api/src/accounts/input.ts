/** Checks the name, email and password people type into the setup, invite and reset forms. */
import { z } from '@hono/zod-openapi';

/** Passwords need at least this many characters. */
export const MIN_PASSWORD_LENGTH = 12;
/** Passwords can contain at most this many characters. */
export const MAX_PASSWORD_LENGTH = 256;

/** The longest name a member can have, in UTF-16 units. */
const MAX_NAME_LENGTH = 100;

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
export function checkName(name: string): string {
  const value = typeof name === 'string' ? name.trim() : '';
  if (!value) throw new AccountInputError('name', 'Enter a name.');
  if (value.length > MAX_NAME_LENGTH) {
    throw new AccountInputError('name', 'Use a name of 100 characters or fewer.');
  }
  return value;
}

/** The name for a member nobody typed one for: the given one, else the email's local part, cut to fit. */
export function defaultName(name: string | null, email: string): string {
  const full = name ?? email.slice(0, email.lastIndexOf('@'));
  // A cut through a surrogate pair would leave half a character at the end.
  return full.slice(0, MAX_NAME_LENGTH).replace(/[\uD800-\uDBFF]$/, '');
}

/**
 * Trims and lowercases an email address. The address rule is the one Better Auth applies when it
 * creates or signs in a member, so an address accepted here never fails there.
 * @throws {AccountInputError} When it is not shaped like an address.
 */
export function checkEmail(email: string): string {
  const value = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (value.length > 254 || !z.email().safeParse(value).success) {
    throw new AccountInputError('email', 'Enter an email address like dana@example.org.');
  }
  return value;
}

/**
 * Returns the password unchanged.
 * @throws {AccountInputError} When it is shorter than MIN_PASSWORD_LENGTH or over 256 characters.
 */
export function checkPassword(password: string): string {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new AccountInputError('password', 'Use a password of at least 12 characters.');
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new AccountInputError('password', 'Use a password of 256 characters or fewer.');
  }
  return password;
}
