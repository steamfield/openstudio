/** Creates a damaged backup for library import tests. */
import { strToU8 } from 'fflate';

const CENTRAL_DIR_HEADER_SIG = 0x02014b50;
/**
 * Marks entry `name` in the zip's central directory with a compression method fflate does not
 * know, so `unzipSync` throws when it reaches that entry, after inflating the ones before it.
 */
export function withUnknownCompression(zip: Uint8Array, name: string): Uint8Array {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const target = strToU8(name);
  for (let offset = 0; offset <= zip.length - 46; offset++) {
    if (view.getUint32(offset, true) !== CENTRAL_DIR_HEADER_SIG) continue;
    const nameLength = view.getUint16(offset + 28, true);
    const entryName = zip.subarray(offset + 46, offset + 46 + nameLength);
    if (entryName.every((byte, index) => byte === target[index]) && nameLength === target.length) {
      view.setUint16(offset + 10, 99, true);
      return zip;
    }
  }
  throw new Error(`The test zip has no entry named ${name}.`);
}
