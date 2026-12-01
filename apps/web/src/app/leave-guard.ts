/** The mounted screen may postpone navigation until its draft has been resolved. */
type LeaveGuard = (proceed: () => void) => void;
let guard: LeaveGuard | null = null;
export function installLeaveGuard(next: LeaveGuard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}
export function requestLeave(proceed: () => void): void {
  if (guard) guard(proceed);
  else proceed();
}
