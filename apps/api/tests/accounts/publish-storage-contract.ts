/** Every backend must perform the same direct object operations without bucket listings. */
import { expect, test } from 'bun:test';
import type { PublishStorage } from '../../src/publish/storage';

export function describePublishStorage(open: () => Promise<PublishStorage>) {
  test('replaces a page, reads binary bytes and removes only the named key', async () => {
    const storage = await open();
    const key = 'c/123456789A/index.html';
    const image = 'c/123456789A/v/1/fallback.png';
    const bytes = new Uint8Array([0, 254, 255]);
    expect(await storage.read(key)).toBeNull();
    await storage.put({
      key,
      contents: 'First edition',
      contentType: 'text/html',
      cache: 'stable',
    });
    await storage.put({ key: image, contents: bytes, contentType: 'image/png', cache: 'version' });
    expect(await storage.read(key)).toEqual(new TextEncoder().encode('First edition'));
    await storage.put({ key, contents: 'Amendment', contentType: 'text/html', cache: 'stable' });
    expect(await storage.read(key)).toEqual(new TextEncoder().encode('Amendment'));
    await storage.remove(key);
    await storage.remove(key);
    expect(await storage.read(key)).toBeNull();
    expect(await storage.read(image)).toEqual(bytes);
    await storage.remove(image);
  });
  test('unsafe object names never escape the publication namespace', async () => {
    const storage = await open();
    for (const key of [
      '',
      '../server.db',
      '/index.html',
      'c/../x',
      'c//x',
      'c/.',
      'c/%2fprivate',
      'c/a\\b',
      'c/test?foo',
      'c/\0',
      'private/x',
    ]) {
      await expect(storage.read(key)).rejects.toThrow('Invalid publication key');
      await expect(storage.remove(key)).rejects.toThrow('Invalid publication key');
      await expect(
        storage.put({ key, contents: 'bad', contentType: 'text/plain', cache: 'stable' }),
      ).rejects.toThrow('Invalid publication key');
    }
  });
}
