/** Verifies provider-bound encryption through the public keyring interface. */
import { expect, test } from 'bun:test';
import { KeyUnreadableError } from '../../src/assistant-proxy/errors';
import { createKeyring } from '../../src/assistant-proxy/keyring';

const secret = 'a-server-secret-with-at-least-thirty-two-characters';
const plaintext = 'sk-example-private-key';

async function expectUnreadable(result: Promise<string>, expected: KeyUnreadableError) {
  await expect(result).rejects.toBeInstanceOf(KeyUnreadableError);
  await expect(result).rejects.toMatchObject({
    name: expected.name,
    provider: expected.provider,
    message: expected.message,
  });
}

test('an encrypted provider key round trips without losing text', async () => {
  const keyring = createKeyring(secret);
  const sealed = await keyring.seal('openrouter', plaintext);
  expect(await keyring.open('openrouter', sealed)).toBe(plaintext);
  expect(sealed.nonce.byteLength).toBe(12);
});

test('another server secret cannot open the stored provider key', async () => {
  const sealed = await createKeyring(secret).seal('openrouter', plaintext);
  await expectUnreadable(
    createKeyring(`${secret}-different`).open('openrouter', sealed),
    new KeyUnreadableError('openrouter'),
  );
});

test('a flipped ciphertext byte is refused as an unreadable key', async () => {
  const keyring = createKeyring(secret);
  const sealed = await keyring.seal('openrouter', plaintext);
  sealed.ciphertext[0] ^= 1;
  await expectUnreadable(keyring.open('openrouter', sealed), new KeyUnreadableError('openrouter'));
});

test('a key sealed for OpenRouter cannot be opened as OpenAI', async () => {
  const keyring = createKeyring(secret);
  const sealed = await keyring.seal('openrouter', plaintext);
  await expectUnreadable(keyring.open('openai', sealed), new KeyUnreadableError('openai'));
});

test('sealing the same key twice produces different nonces and ciphertexts', async () => {
  const keyring = createKeyring(secret);
  const first = await keyring.seal('openrouter', plaintext);
  const second = await keyring.seal('openrouter', plaintext);
  expect(first.nonce).not.toEqual(second.nonce);
  expect(first.ciphertext).not.toEqual(second.ciphertext);
});
