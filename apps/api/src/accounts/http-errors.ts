/**
 * Maps the accounts module's typed refusals to the API's error envelope, with the refusal's own
 * sentence. `installErrorHandlers` calls this after the library's `statusFor`.
 */
import { BackupFailedError, BackupRunningError } from '../backup';
import { AppError } from '../errors';
import { AgentTokenNameError } from './agent-tokens';
import { AccountInputError } from './input';
import { LinkUnusableError } from './links';
import { SetupCodeError, SetupDoneError } from './setup';
import { EmailTakenError, LastAdminError, MemberNotFoundError } from './users';

/** The envelope error for an accounts refusal, or null when `error` is not one. */
export function accountFailure(error: unknown): AppError | null {
  if (error instanceof AccountInputError)
    return new AppError(
      'invalid_input',
      [{ path: error.field, message: error.message }],
      error.message,
    );
  if (error instanceof AgentTokenNameError)
    return new AppError('invalid_input', [{ path: 'name', message: error.message }], error.message);
  if (error instanceof SetupCodeError)
    return new AppError('invalid_input', [{ path: 'code', message: error.message }], error.message);
  if (error instanceof MemberNotFoundError)
    return new AppError('not_found', undefined, error.message);
  if (error instanceof LastAdminError) return new AppError('last_admin', undefined, error.message);
  if (error instanceof EmailTakenError)
    return new AppError('email_taken', undefined, error.message);
  if (error instanceof SetupDoneError) return new AppError('setup_done', undefined, error.message);
  if (error instanceof LinkUnusableError)
    return new AppError('link_unusable', undefined, error.message);
  if (error instanceof BackupRunningError)
    return new AppError('backup_running', undefined, error.message);
  if (error instanceof BackupFailedError)
    return new AppError('backup_failed', undefined, error.message);
  return null;
}
