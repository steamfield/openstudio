/** Bind the administrator's choice to a specific provider and client registration. */
import { AppError, BadRequestError } from '../../errors';
import type { AccountsDeps } from '../deps';

/** Operator credentials for a single trusted identity provider. */
export interface OidcSettings {
  issuer: string;
  clientId: string;
  clientSecret: string;
  /** Accept an email the provider sends without any `email_verified` claim. */
  trustEmail?: true;
  /** Lowercase domains whose verified addresses get a member account at first sign-in. */
  allowedDomains?: string[];
  /** Organization sign-in is the only way in, and passwords are off. */
  only?: true;
}

/** The exact callback path registered with the configured issuer. */
export const CALLBACK_PATH = '/sign-in/oidc/callback';

/** Whether this server turned passwords off in favor of organization sign-in. */
export function organizationOnly({ oidc }: Pick<AccountsDeps, 'oidc'>): boolean {
  return oidc?.only === true;
}

/** What every refused password page and route says while passwords are off. */
export const PASSWORDS_OFF = 'Passwords are turned off here. Sign in with your organization.';

/** Refuses a password request while passwords are off.
 * @throws {AppError} With code `forbidden` when organization sign-in is the only way in. */
export function requirePasswords(deps: Pick<AccountsDeps, 'oidc'>): void {
  if (organizationOnly(deps)) throw new AppError('forbidden', undefined, PASSWORDS_OFF);
}

/** A changed registration needs explicit approval. A secret rotation does not. */
function registration({ oidc }: AccountsDeps) {
  return oidc ? JSON.stringify([oidc.issuer, oidc.clientId]) : null;
}

/** Disclose only what the administrator needs to register and recognize the provider. */
export function signInSettings(deps: AccountsDeps) {
  const current = deps.db
    .prepare<{ value: string }>("SELECT value FROM setting WHERE key='oidc.registration'")
    .get();
  return {
    issuer: deps.oidc?.issuer ?? null,
    callback: deps.site.origin + CALLBACK_PATH,
    enabled: organizationOnly(deps) || current?.value === registration(deps),
    only: organizationOnly(deps),
  };
}

/** Change the enabled registration and return the new public settings.
 * @throws {AppError} With code `forbidden` when the operator made organization sign-in the only way in.
 * @throws {BadRequestError} When no operator has configured a provider. */
export function setSignInEnabled(deps: AccountsDeps, enabled: boolean) {
  if (organizationOnly(deps))
    throw new AppError(
      'forbidden',
      undefined,
      "Organization sign-in is turned on by the server's settings.",
    );
  const id = registration(deps);
  if (enabled && !id)
    throw new BadRequestError([
      { path: 'enabled', message: 'Configure OpenID Connect on the server first.' },
    ]);
  if (enabled)
    deps.db
      .prepare("INSERT OR REPLACE INTO setting(key,value) VALUES ('oidc.registration',?)")
      .run(id);
  else deps.db.run("DELETE FROM setting WHERE key='oidc.registration'");
  return signInSettings(deps);
}
