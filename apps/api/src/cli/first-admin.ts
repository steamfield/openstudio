/** Validates session length and the first admin's settings before the database opens. */
import type { FirstAdminSettings } from '../accounts/first-admin';
import { AccountInputError, checkEmail, checkPassword } from '../accounts/input';
import { checkWorkspace } from '../accounts/setup';

type Environment = Record<string, string | undefined>;

/** Hours a session may last, undefined for the default, or the sentence that refuses the setting. */
export function sessionHoursSetting(env: Environment): number | string | undefined {
  const text = env.OPENSTUDIO_SESSION_HOURS;
  if (!text) return undefined;
  const hours = Number(text);
  if (!/^[1-9]\d*$/.test(text) || hours > 720)
    return 'Set OPENSTUDIO_SESSION_HOURS to a whole number of hours from 1 to 720.';
  return hours;
}

/**
 * The admin to create when the server has none, or the sentence that refuses the settings.
 * @param organizationOnly - Passwords are off, so the admin needs none and one that is set is ignored.
 */
export function firstAdminSettings(
  env: Environment,
  organizationOnly: boolean,
): FirstAdminSettings | string | undefined {
  const email = env.OPENSTUDIO_ADMIN_EMAIL;
  const workspace = env.OPENSTUDIO_WORKSPACE;
  const password = env.OPENSTUDIO_ADMIN_PASSWORD;
  if (!email && !workspace && !password) return undefined;
  if (!email || !workspace || !(password || organizationOnly))
    return organizationOnly
      ? 'Set OPENSTUDIO_ADMIN_EMAIL and OPENSTUDIO_WORKSPACE together.'
      : 'Set OPENSTUDIO_ADMIN_EMAIL, OPENSTUDIO_ADMIN_PASSWORD and OPENSTUDIO_WORKSPACE together.';
  try {
    return {
      email: checkEmail(email),
      workspace: checkWorkspace(workspace),
      ...(organizationOnly || !password ? {} : { password: checkPassword(password) }),
    };
  } catch (error) {
    if (!(error instanceof AccountInputError)) throw error;
    return SETTING_REFUSALS[error.field];
  }
}

/** Input refusals name form fields, so each becomes a sentence naming its setting. */
const SETTING_REFUSALS: Record<AccountInputError['field'], string> = {
  name: 'Set OPENSTUDIO_ADMIN_EMAIL to an email address like dana@example.org.',
  email: 'Set OPENSTUDIO_ADMIN_EMAIL to an email address like dana@example.org.',
  password: 'Set OPENSTUDIO_ADMIN_PASSWORD to a password of 12 to 256 characters.',
  workspace: 'Set OPENSTUDIO_WORKSPACE to a name of 60 characters or fewer.',
};
