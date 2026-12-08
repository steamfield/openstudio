/** Encrypts provider keys with a secret-derived, provider-bound WebCrypto key. */
import type { OrganizationProvider } from '@openstudio/assistant/proxy-wire';
import { KeyUnreadableError } from './errors';

/** The encrypted key and its per-write nonce. */
export interface SealedKey {
  nonce: Uint8Array;
  ciphertext: Uint8Array;
}
/** The credential boundary for storing and reading encrypted provider keys. */
export interface Keyring {
  /** Encrypts a credential with a new random nonce.
   * @throws {Error} If WebCrypto cannot derive the key or encrypt.
   */
  seal(provider: OrganizationProvider, key: string): Promise<SealedKey>;
  /** Decrypts a credential for its original provider.
   * @throws {KeyUnreadableError} If the credential cannot be decrypted.
   */
  open(provider: OrganizationProvider, sealed: SealedKey): Promise<string>;
}

async function deriveKey(secret: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: encoder.encode('openstudio'),
      info: encoder.encode('openstudio provider keys v1'),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Creates a keyring deriving its AES key once, on first use. */
export function createKeyring(secret: string): Keyring {
  const encoder = new TextEncoder();
  let derived: Promise<CryptoKey> | undefined;
  const key = () => {
    derived ??= deriveKey(encoder.encode(secret));
    return derived;
  };
  return {
    async seal(provider, plaintext) {
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: nonce, additionalData: encoder.encode(provider) },
        await key(),
        encoder.encode(plaintext),
      );
      return { nonce, ciphertext: new Uint8Array(ciphertext) };
    },
    async open(provider, sealed) {
      try {
        const plaintext = await crypto.subtle.decrypt(
          {
            name: 'AES-GCM',
            iv: new Uint8Array(sealed.nonce),
            additionalData: encoder.encode(provider),
          },
          await key(),
          new Uint8Array(sealed.ciphertext),
        );
        return new TextDecoder().decode(plaintext);
      } catch (cause) {
        const error = new KeyUnreadableError(provider);
        error.cause = cause;
        throw error;
      }
    },
  };
}
