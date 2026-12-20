/** Checks the fields a visitor types into the demo's request-access form. */
import { AccountInputError, checkEmail, checkName } from '../accounts/input';

/** The longest organization name the form keeps. */
export const MAX_ORGANIZATION_LENGTH = 200;
/** The longest description of what the visitor wants to publish. */
export const MAX_NOTE_LENGTH = 1000;

/** A request's checked, trimmed fields. */
export interface AccessRequestInput {
  name: string;
  email: string;
  organization: string;
  note: string;
}

/** One request field a visitor must correct, with the sentence to show beside it. */
export class AccessRequestInputError extends Error {
  override name = 'AccessRequestInputError';
  constructor(
    readonly field: keyof AccessRequestInput,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Trims and checks every request field, reusing the account rules for name and email.
 * @throws {AccessRequestInputError} When a field is empty, too long or, for email, not an address.
 */
export function checkAccessRequest(fields: Record<string, string>): AccessRequestInput {
  return {
    name: accountField(() => checkName(fields.name ?? '')),
    email: accountField(() => checkEmail(fields.email ?? '')),
    organization: boundedText(fields.organization, 'organization', {
      max: MAX_ORGANIZATION_LENGTH,
      empty: 'Enter your organization.',
    }),
    note: boundedText(fields.note, 'note', {
      max: MAX_NOTE_LENGTH,
      empty: 'Say what you want to publish.',
    }),
  };
}

/** Converts an account rule's refusal into a request field refusal. */
function accountField(check: () => string): string {
  try {
    return check();
  } catch (error) {
    if (!(error instanceof AccountInputError)) throw error;
    if (error.field !== 'name' && error.field !== 'email') throw error;
    throw new AccessRequestInputError(error.field, error.message);
  }
}

/** Trims a required free-text field and refuses it when empty or over `max` characters. */
function boundedText(
  value: string | undefined,
  field: 'organization' | 'note',
  rule: { max: number; empty: string },
): string {
  const text = (value ?? '').trim();
  if (!text) throw new AccessRequestInputError(field, rule.empty);
  if (text.length > rule.max)
    throw new AccessRequestInputError(field, `Use ${rule.max} characters or fewer.`);
  return text;
}
