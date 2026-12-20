/** Works out what a requester's private page can offer, from the request and its invite. */

/** What an approved request's latest invite looks like now. */
export interface InviteState {
  usedAt: number | null;
  expiresAt: number;
}

/**
 * Where a request stands for its requester. `approved` means a new invite may be created now;
 * `invite-open` means the last one still works, `invite-used` that it was redeemed (or the email
 * already belongs to a member) and `invite-withdrawn` that an admin revoked it.
 */
export type RequestStage =
  'pending' | 'declined' | 'approved' | 'invite-open' | 'invite-used' | 'invite-withdrawn';

/**
 * Decides a request's stage. An approved request issues one invite at a time and a new one only
 * after the last expired unused, so a redeemed or revoked invite never leads to another.
 *
 * @param invite - Undefined when no invite was created yet; null when its record is gone.
 */
export function requestStage(request: {
  status: 'pending' | 'approved' | 'declined';
  invite: InviteState | null | undefined;
  emailIsMember: boolean;
  now: number;
}): RequestStage {
  const { status, invite, emailIsMember, now } = request;
  if (status !== 'approved') return status;
  if (emailIsMember) return 'invite-used';
  if (invite === undefined) return 'approved';
  if (invite === null) return 'invite-withdrawn';
  if (invite.usedAt !== null) return 'invite-used';
  return invite.expiresAt > now ? 'invite-open' : 'approved';
}
