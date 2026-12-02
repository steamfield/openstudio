/** Exercises the key vault against browser IndexedDB and WebCrypto. */

import { PROVIDER_IDS } from '@openstudio/assistant/provider-id';
import { deleteDB, type IDBPDatabase, openDB } from 'idb';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const databaseName = 'openstudio-keys';
const openrouterKey = 'sk-or-v1-abc3f9a';
const customKey = 'local-密钥-abcd';
const baseUrl = 'http://localhost:11434/v1';
const rememberedLine = { provider: 'openrouter', label: '••••3f9a', remembered: true };

beforeEach(async () => {
  vi.resetModules();
  await deleteDB(databaseName);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await deleteDB(databaseName);
});

let reload = 0;
async function reloadVault(): Promise<typeof import('./vault')> {
  vi.resetModules();
  // Browser ESM retains its native cache after resetModules, so use a fresh URL too.
  return import(/* @vite-ignore */ `./vault.ts?reload=${++reload}`);
}

async function inspectDatabase<T>(inspect: (db: IDBPDatabase) => Promise<T>): Promise<T> {
  const db = await openDB(databaseName);
  try {
    return await inspect(db);
  } finally {
    db.close();
  }
}

test('masks key labels and disables remembering on shared GitHub Pages hosts', async () => {
  const { keyLabel, rememberAllowed } = await reloadVault();
  expect(keyLabel(openrouterKey)).toBe('••••3f9a');
  expect(
    [
      'tryopendata.github.io',
      'a.b.github.io',
      'TryOpenData.GitHub.IO.',
      'github.io',
      'localhost',
      'studio.example.com',
      'github.io.example.com',
      'notgithub.io',
    ].map(rememberAllowed),
  ).toEqual([false, false, false, false, true, true, true, true]);
});

test('keeps session keys only until a fresh module load without generating a CryptoKey', async () => {
  const vault = await reloadVault();
  const line = { ...rememberedLine, remembered: false };
  expect(await vault.keepKey('openrouter', openrouterKey, { remember: false })).toEqual(line);
  expect(await vault.getKey('openrouter')).toEqual({ ...line, key: openrouterKey });
  expect(await vault.keyLines()).toEqual([line]);
  await inspectDatabase(async (db) => {
    expect(await db.getAll('keys')).toEqual([]);
    expect(await db.getAll('crypto')).toEqual([]);
  });
  const reloaded = await reloadVault();
  expect(await reloaded.getKey('openrouter')).toBeNull();
  expect(await reloaded.keyLines()).toEqual([]);
});

test('remembers encrypted keys with only their masked metadata and a non-extractable CryptoKey', async () => {
  const vault = await reloadVault();
  const line = { provider: 'custom', label: '••••abcd', remembered: true, baseUrl };
  expect(await vault.keepKey('custom', customKey, { remember: true, baseUrl })).toEqual(line);
  await inspectDatabase(async (db) => {
    expect(db.transaction('keys').store.keyPath).toBe('provider');
    const records = await db.getAll('keys');
    const [record] = records;
    expect(records).toEqual([
      {
        provider: 'custom',
        label: '••••abcd',
        baseUrl,
        iv: expect.any(Uint8Array),
        ciphertext: expect.any(ArrayBuffer),
      },
    ]);
    expect(record.iv.byteLength).toBe(12);
    expect(new TextDecoder().decode(record.ciphertext)).not.toContain(customKey);
    const storedKeys: CryptoKey[] = await db.getAll('crypto');
    expect(storedKeys).toEqual([expect.any(CryptoKey)]);
    const [storedKey] = storedKeys;
    expect(storedKey).toMatchObject({
      type: 'secret',
      algorithm: { name: 'AES-GCM', length: 256 },
      extractable: false,
      usages: ['encrypt', 'decrypt'],
    });
    await expect(crypto.subtle.exportKey('raw', storedKey)).rejects.toMatchObject({
      name: 'InvalidAccessError',
    });
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: record.iv },
      storedKey,
      record.ciphertext,
    );
    expect(new TextDecoder().decode(decrypted)).toBe(customKey);
  });
  const reloaded = await reloadVault();
  expect(await reloaded.getKey('custom')).toEqual({ ...line, key: customKey });
  expect(await reloaded.keyLines()).toEqual([line]);
});

test('uses a fresh 12-byte IV for every write while retaining the encryption key', async () => {
  const vault = await reloadVault();
  const records: { iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer }[] = [];
  for (let write = 0; write < 3; write++) {
    await vault.keepKey('openrouter', openrouterKey, { remember: true });
    records.push(await inspectDatabase((db) => db.get('keys', 'openrouter')));
  }
  expect(records.map((record) => record.iv.byteLength)).toEqual([12, 12, 12]);
  for (const [index, record] of records.entries()) {
    for (const earlier of records.slice(0, index)) {
      expect(record.iv).not.toEqual(earlier.iv);
      expect(new Uint8Array(record.ciphertext)).not.toEqual(new Uint8Array(earlier.ciphertext));
    }
  }
  await inspectDatabase(async (db) => {
    const storedKeys: CryptoKey[] = await db.getAll('crypto');
    expect(storedKeys).toEqual([expect.any(CryptoKey)]);
    for (const record of records) {
      const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: record.iv },
        storedKeys[0],
        record.ciphertext,
      );
      expect(new TextDecoder().decode(decrypted)).toBe(openrouterKey);
    }
  });
});

test('shares the first encryption key across concurrent fresh vaults and lists providers in display order', async () => {
  const first = await reloadVault();
  const second = await reloadVault();
  await Promise.all(
    PROVIDER_IDS.toReversed().map((provider, index) =>
      (index % 2 ? first : second).keepKey(provider, openrouterKey, { remember: true }),
    ),
  );
  const reloaded = await reloadVault();
  expect(await reloaded.keyLines()).toEqual(
    PROVIDER_IDS.map((provider) => ({ ...rememberedLine, provider })),
  );
  expect(await Promise.all(PROVIDER_IDS.map(reloaded.getKey))).toEqual(
    PROVIDER_IDS.map((provider) => ({ ...rememberedLine, provider, key: openrouterKey })),
  );
});

test.each([
  false,
  true,
])('forgets both session and persisted keys (remembered: %s)', async (remember) => {
  const vault = await reloadVault();
  await vault.keepKey('openrouter', openrouterKey, { remember });
  expect(await vault.getKey('openrouter')).toEqual({
    ...rememberedLine,
    remembered: remember,
    key: openrouterKey,
  });
  await vault.forgetKey('openrouter');
  expect(await vault.getKey('openrouter')).toBeNull();
  expect(await vault.keyLines()).toEqual([]);
  expect(await (await reloadVault()).getKey('openrouter')).toBeNull();
});

test('replaces a remembered key with a tab-only key and can remember its next replacement', async () => {
  const vault = await reloadVault();
  await vault.keepKey('openrouter', openrouterKey, { remember: true });
  await vault.keepKey('openrouter', 'replacement-1234', { remember: false });
  expect(await vault.getKey('openrouter')).toEqual({
    provider: 'openrouter',
    label: '••••1234',
    remembered: false,
    key: 'replacement-1234',
  });
  expect(await (await reloadVault()).getKey('openrouter')).toBeNull();
  await vault.keepKey('openrouter', 'remember-again-5678', { remember: true });
  const expected = {
    provider: 'openrouter',
    label: '••••5678',
    remembered: true,
    key: 'remember-again-5678',
  };
  expect(await vault.getKey('openrouter')).toEqual(expected);
  expect(await (await reloadVault()).getKey('openrouter')).toEqual(expected);
});

test('refuses empty and non-text keys without replacing an existing key', async () => {
  const vault = await reloadVault();
  await vault.keepKey('openrouter', openrouterKey, { remember: true });
  for (const invalid of ['', ' \n\t', null, undefined, 42, {}]) {
    await expect(
      Reflect.apply(vault.keepKey, undefined, ['openrouter', invalid, { remember: true }]),
    ).rejects.toMatchObject({
      name: 'KeyStorageError',
      message: 'Enter an API key before connecting.',
    });
  }
  expect(await vault.getKey('openrouter')).toEqual({ ...rememberedLine, key: openrouterKey });
});

test('refuses unknown providers without storing their input', async () => {
  const vault = await reloadVault();
  for (const operation of [vault.getKey, vault.keepKey, vault.forgetKey]) {
    await expect(
      Reflect.apply(operation, undefined, ['unknown', openrouterKey, { remember: true }]),
    ).rejects.toMatchObject({
      name: 'KeyStorageError',
      message: 'Choose a supported assistant provider.',
    });
  }
  expect(await vault.keyLines()).toEqual([]);
});

test.each([
  'ciphertext',
  'crypto',
  'missing IV',
  'invalid IV',
])('deletes an undecryptable record and logs once without its contents (damaged: %s)', async (damaged) => {
  const vault = await reloadVault();
  await vault.keepKey('openrouter', openrouterKey, { remember: true });
  await inspectDatabase(async (db) => {
    if (damaged === 'crypto') await db.clear('crypto');
    else {
      const record = await db.get('keys', 'openrouter');
      await db.put(
        'keys',
        damaged === 'missing IV'
          ? { ...record, iv: undefined }
          : damaged === 'invalid IV'
            ? { ...record, iv: 'invalid' }
            : { ...record, ciphertext: new Uint8Array([1, 2, 3]).buffer },
      );
    }
  });
  const damagedRecords = await inspectDatabase((db) => db.getAll('keys'));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(await vault.keyLines()).toEqual([rememberedLine]);
  expect(await inspectDatabase((db) => db.getAll('keys'))).toEqual(damagedRecords);
  expect(await vault.getKey('openrouter')).toBeNull();
  expect(await vault.getKey('openrouter')).toBeNull();
  expect(await vault.keyLines()).toEqual([]);
  expect(await inspectDatabase((db) => db.getAll('keys'))).toEqual([]);
  expect(log.mock.calls).toEqual([
    ['A remembered assistant key could not be decrypted and was removed.', expect.any(Error)],
  ]);
});

test('opens only the separate keys database through every entry point', async () => {
  const opened = vi.spyOn(indexedDB, 'open');
  const vault = await reloadVault();
  await vault.getKey('openrouter');
  await vault.keepKey('openrouter', openrouterKey, { remember: false });
  await vault.keepKey('custom', customKey, { remember: true, baseUrl });
  await vault.keyLines();
  await vault.forgetKey('openrouter');
  await vault.forgetKey('custom');
  expect(new Set(opened.mock.calls.map(([name]) => name))).toEqual(new Set([databaseName]));
});

test('hides short keys completely in labels and persisted metadata', async () => {
  const vault = await reloadVault();
  expect
    .soft(['tiny-key', '12345678901', '123456789012'].map(vault.keyLabel))
    .toEqual(['••••', '••••', '••••9012']);
  const line = { provider: 'openrouter', label: '••••', remembered: true };
  expect.soft(await vault.keepKey('openrouter', 'tiny-key', { remember: true })).toEqual(line);
  const records = await inspectDatabase((db) => db.getAll('keys'));
  expect(records).toEqual([
    {
      provider: 'openrouter',
      label: '••••',
      iv: expect.any(Uint8Array),
      ciphertext: expect.any(ArrayBuffer),
    },
  ]);
  expect(new TextDecoder().decode(records[0].ciphertext)).not.toContain('tiny-key');
  expect(await (await reloadVault()).getKey('openrouter')).toEqual({ ...line, key: 'tiny-key' });
});

test.each([
  false,
  true,
])('trims keys before labeling and keeping them (remembered: %s)', async (remember) => {
  const vault = await reloadVault();
  const line = { ...rememberedLine, remembered: remember };
  expect.soft(await vault.keepKey('openrouter', ` ${openrouterKey}\n`, { remember })).toEqual(line);
  expect(await vault.getKey('openrouter')).toEqual({ ...line, key: openrouterKey });
  if (remember)
    expect(await (await reloadVault()).getKey('openrouter')).toEqual({
      ...line,
      key: openrouterKey,
    });
});

test.each([
  false,
  true,
])('connects custom endpoints without a key (remembered: %s)', async (remember) => {
  const vault = await reloadVault();
  const line = { provider: 'custom', label: '', remembered: remember, baseUrl };
  expect(await vault.keepKey('custom', ' \n', { remember, baseUrl })).toEqual(line);
  expect(await vault.getKey('custom')).toEqual({ ...line, key: '' });
  expect(await vault.keyLines()).toEqual([line]);
  if (remember) expect(await (await reloadVault()).getKey('custom')).toEqual({ ...line, key: '' });
});

test('requires a key except for custom endpoints with a nonempty base URL', async () => {
  const vault = await reloadVault();
  for (const provider of PROVIDER_IDS) {
    const options =
      provider === 'custom'
        ? [{ remember: false }, { remember: false, baseUrl: '  ' }]
        : [{ remember: false, baseUrl }];
    for (const option of options) {
      await expect(vault.keepKey(provider, '', option)).rejects.toMatchObject({
        name: 'KeyStorageError',
        message: 'Enter an API key before connecting.',
      });
    }
  }
  expect(await vault.keyLines()).toEqual([]);
});

test.each([
  'open',
  'transaction',
])('keeps tab-only keys and refuses remembering when storage cannot %s', async (fault) => {
  const vault = await reloadVault();
  await vault.keepKey('openai', openrouterKey, { remember: true });
  const cause = new DOMException('Storage is disabled.', 'SecurityError');
  if (fault === 'open')
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw cause;
    });
  else
    vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
      throw cause;
    });
  const line = { ...rememberedLine, remembered: false };
  await expect
    .soft(vault.keepKey('openrouter', openrouterKey, { remember: false }))
    .resolves.toEqual(line);
  await expect.soft(vault.getKey('openrouter')).resolves.toEqual({ ...line, key: openrouterKey });
  await expect.soft(vault.getKey('openai')).resolves.toBeNull();
  await expect.soft(vault.keyLines()).resolves.toEqual([line]);
  await expect(
    vault.keepKey('custom', customKey, { remember: true, baseUrl }),
  ).rejects.toMatchObject({
    name: 'KeyStorageError',
    message: 'This browser can’t remember keys here. Keep the key for this tab only.',
    cause,
  });
});

test('forgets the session key before reporting a failed persisted deletion', async () => {
  const vault = await reloadVault();
  await vault.keepKey('openrouter', openrouterKey, { remember: false });
  const cause = new DOMException('Storage is disabled.', 'SecurityError');
  vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw cause;
  });
  await expect
    .soft(vault.forgetKey('openrouter'))
    .rejects.toMatchObject({ name: 'KeyStorageError', cause });
  await expect(vault.getKey('openrouter')).resolves.toBeNull();
});

test('lists remembered metadata once without decryption and overlays session keys in provider order', async () => {
  const vault = await reloadVault();
  await vault.keepKey('custom', customKey, { remember: false, baseUrl });
  const otherTab = await reloadVault();
  await otherTab.keepKey('custom', 'other-tab-1234', { remember: true, baseUrl });
  await otherTab.keepKey('openrouter', openrouterKey, { remember: true });
  const opened = vi.spyOn(indexedDB, 'open');
  expect(await vault.keyLines()).toEqual([
    rememberedLine,
    { provider: 'custom', label: '••••abcd', remembered: false, baseUrl },
  ]);
  expect(opened.mock.calls).toEqual([[databaseName, 1]]);
});

test('preserves a fresh key written by another vault while an older record fails decryption', async () => {
  const reader = await reloadVault();
  const writer = await reloadVault();
  await reader.keepKey('openrouter', openrouterKey, { remember: true });
  await inspectDatabase(async (db) => {
    const record = await db.get('keys', 'openrouter');
    await db.put('keys', { ...record, ciphertext: new Uint8Array([1, 2, 3]).buffer });
  });
  const started = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const decrypt = crypto.subtle.decrypt.bind(crypto.subtle);
  vi.spyOn(crypto.subtle, 'decrypt').mockImplementationOnce(async (...args) => {
    started.resolve();
    await resume.promise;
    return decrypt(...args);
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const reading = reader.getKey('openrouter');
  try {
    await started.promise;
    await writer.keepKey('openrouter', 'fresh-key-1234', { remember: true });
  } finally {
    resume.resolve();
  }
  expect(await reading).toBeNull();
  expect(await reader.getKey('openrouter')).toEqual({
    provider: 'openrouter',
    label: '••••1234',
    remembered: true,
    key: 'fresh-key-1234',
  });
});

test('refuses remembering on shared origins while allowing tab-only keys there', async () => {
  const vault = await reloadVault();
  const options = { remember: true, hostname: 'tryopendata.github.io' };
  await expect(vault.keepKey('openrouter', openrouterKey, options)).rejects.toMatchObject({
    name: 'KeyStorageError',
    message: 'This address is shared with other sites, so keys can’t be remembered here.',
  });
  expect(await vault.keyLines()).toEqual([]);
  expect(await vault.keepKey('openrouter', openrouterKey, { ...options, remember: false })).toEqual(
    { ...rememberedLine, remembered: false },
  );
});
