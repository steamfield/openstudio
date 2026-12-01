/** Defines the storage keys and channel prefix shared by both sides of OpenRouter sign-in. */

/** Stores the verifier, state and return address for same-tab sign-in. */
export const OPENROUTER_SESSION_KEY = 'openstudio-openrouter-signin';

/** Stores the returned code and state until the editor completes same-tab sign-in. */
export const OPENROUTER_CALLBACK_KEY = 'openstudio-openrouter-callback';

/** Prefixes the state-specific channel that returns a popup's authorization code. */
export const OPENROUTER_CHANNEL_PREFIX = 'openstudio-openrouter-';
