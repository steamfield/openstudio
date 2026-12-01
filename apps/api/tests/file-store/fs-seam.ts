import type { BufferView, NonSharedBuffer } from 'node:buffer';
import type {
  BigIntStats,
  PathLike,
  ReadFileOptionsWithBuffer,
  ReadFileOptionsWithBufferEncoding,
  ReadFileOptionsWithStringEncoding,
  StatOptions,
  Stats,
} from 'node:fs';
import * as fs from 'node:fs/promises';

/** Hooks around real filesystem calls, retaining all of Node's overloads. */
export function reads(
  before: (path: string) => Promise<void>,
  after: (path: string, text: string) => Promise<void> = async () => {},
): typeof fs.readFile {
  type Path = Parameters<typeof fs.readFile>[0];
  type Options = Parameters<typeof fs.readFile>[1];
  function read<T extends NodeJS.ArrayBufferView>(
    path: Path,
    options: ReadFileOptionsWithBuffer<T>,
  ): Promise<BufferView<T>>;
  function read(
    path: Path,
    options?: ReadFileOptionsWithBufferEncoding | null,
  ): Promise<NonSharedBuffer>;
  function read(
    path: Path,
    options: BufferEncoding | ReadFileOptionsWithStringEncoding,
  ): Promise<string>;
  function read(path: Path, options: Options): Promise<string | NonSharedBuffer>;
  async function read(path: Path, options?: Options): Promise<string | NodeJS.ArrayBufferView> {
    await before(String(path));
    const result = await fs.readFile(path, options ?? null);
    await after(String(path), result.toString());
    return result;
  }
  return read;
}

export function stats(
  before: (path: string) => Promise<void>,
  after: (path: string, stat: Stats | BigIntStats) => Promise<void> = async () => {},
): typeof fs.lstat {
  function stat(path: PathLike, options?: StatOptions & { bigint?: false }): Promise<Stats>;
  function stat(path: PathLike, options: StatOptions & { bigint: true }): Promise<BigIntStats>;
  function stat(path: PathLike, options?: StatOptions): Promise<Stats | BigIntStats>;
  async function stat(path: PathLike, options?: StatOptions): Promise<Stats | BigIntStats> {
    await before(String(path));
    const result = await fs.lstat(path, options);
    await after(String(path), result);
    return result;
  }
  return stat;
}
