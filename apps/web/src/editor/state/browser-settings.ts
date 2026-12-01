/** Browser preferences kept outside chart documents. */
const SITE_ADDRESS_KEY = 'openstudio.site-address';

/** Reads the address used in embed snippets. @throws Never. */
export function readSiteAddress(): string {
  try {
    return localStorage.getItem(SITE_ADDRESS_KEY) ?? '';
  } catch (cause) {
    console.warn('Could not read the embed site address from browser storage.', cause);
    return '';
  }
}

/** Remembers the address for the next editor visit. @throws Never. */
export function writeSiteAddress(address: string): void {
  try {
    localStorage.setItem(SITE_ADDRESS_KEY, address);
  } catch (cause) {
    console.warn('Could not remember the embed site address in browser storage.', cause);
  }
}
