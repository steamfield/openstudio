/** Defines the storage keys and channel prefix shared by both sides of the OpenData handoff. */

/** Stores the verifier, state and return address for a same-tab connect. */
export const CONNECT_SESSION = 'openstudio-opendata-connect';

/** Stores the returned code and state until the editor or `#/new` finishes a same-tab connect. */
export const CONNECT_CALLBACK = 'openstudio-opendata-callback';

/** Prefixes the state-specific channel that returns a popup's code. */
export const CONNECT_CHANNEL = 'openstudio-opendata-';

/** Stores the request or search to resume after a same-tab connect. */
export const CONNECT_RESUME = 'openstudio-opendata-resume';
