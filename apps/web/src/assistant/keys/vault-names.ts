/** Names the key database, shared by the vault and the main bundle's key-present check. */

/** The IndexedDB database that holds remembered provider keys, separate from the library. */
export const KEYS_DATABASE = 'openstudio-keys';

/** The object store of encrypted key records, keyed by provider. */
export const KEYS_STORE = 'keys';
