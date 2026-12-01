/** Tells the main bundle whether any assistant key exists, without loading the vault. */

/** Records that this tab now holds, or no longer holds, a session key. Lane 4/c implements it. */
export function announceKeyChange(_sessionKeyHeld: boolean): void {}

/** True once a key is remembered on this device or held by this tab. Lane 4/c implements it. */
export function useKeyPresent(): boolean {
  return false;
}
