/**
 * Decides what a provider's claims say about a person: their name, their email and whether that
 * email is verified. The claims come from the ID token and, when the token leaves something out,
 * from UserInfo. Both are untrusted JSON whose fields can have any type.
 */
import { AccountInputError, checkEmail } from '../input';

/** The claims sign-in reads, as the provider sent them. */
export interface ProfileClaims {
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
  [claim: string]: unknown;
}

/** What the claims establish about the person. */
export interface Profile {
  /** A trimmed, lowercase address, or null when the provider sent none that is usable. */
  email: string | null;
  /** True only when `email` is present and the provider, or the operator's trust, vouches for it. */
  emailVerified: boolean;
  /** The display name, or null when the provider sent none. */
  name: string | null;
}

/** Whether the ID token leaves out the email or its verification, so UserInfo is worth asking. */
export function needsUserInfo(idToken: ProfileClaims): boolean {
  return typeof idToken.email !== 'string' || idToken.email_verified === undefined;
}

/**
 * Combines the ID token's claims with UserInfo's.
 *
 * @param userInfo - Null when it wasn't needed or the provider has no such endpoint.
 * @param trustEmail - Accept an email the provider sends without any `email_verified` claim.
 */
export function profileFrom(
  idToken: ProfileClaims,
  userInfo: ProfileClaims | null,
  trustEmail: boolean,
): Profile {
  const email = usableEmail(typeof idToken.email === 'string' ? idToken.email : userInfo?.email);
  return {
    email,
    emailVerified: email !== null && isVouchedFor(email, idToken, userInfo ?? {}, trustEmail),
    name: displayName(idToken.name) ?? displayName(userInfo?.name),
  };
}

/** Whether the claims, or the operator's trust when there are none, vouch for `email`. */
function isVouchedFor(
  email: string,
  idToken: ProfileClaims,
  userInfo: ProfileClaims,
  trustEmail: boolean,
): boolean {
  const statements = [idToken.email_verified, userInfo.email_verified];
  if (statements.includes(false)) return false;
  const addresses = [idToken, userInfo].filter((claims) => typeof claims.email === 'string');
  // Two different addresses for one person leave no way to tell which one is theirs.
  if (addresses.some((claims) => usableEmail(claims.email) !== email)) return false;
  if (addresses.some((claims) => claims.email_verified === true)) return true;
  // A malformed claim, such as the string "true", is a statement we can't read, not a missing one.
  return trustEmail && statements.every((stated) => stated === undefined || stated === true);
}

/**
 * The address in its stored form, or null when it isn't one.
 * @throws Errors other than the address check's refusal.
 */
function usableEmail(claim: unknown): string | null {
  if (typeof claim !== 'string') return null;
  try {
    return checkEmail(claim);
  } catch (error) {
    if (error instanceof AccountInputError) return null;
    throw error;
  }
}

/** A trimmed name, or null when the claim is missing, blank or not text. */
function displayName(claim: unknown): string | null {
  return typeof claim === 'string' && claim.trim() ? claim.trim() : null;
}
