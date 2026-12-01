/** The mounted screen may postpone navigation until its draft has been resolved. */
type LeaveGuard = (proceed: () => void) => void;
let guard: LeaveGuard | null = null;
/** Installs the single screen guard; the last installed wins, and only its cleanup removes it. */
export function installLeaveGuard(next: LeaveGuard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}
/** Asks the active guard, or runs proceed synchronously when no screen has installed one. */
export function requestLeave(proceed: () => void): void {
  if (guard) guard(proceed);
  else proceed();
}
