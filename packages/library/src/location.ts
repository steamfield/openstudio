export interface ServerTag {
  token: string;
  folder: string;
  version: string;
}

export type StoreLocation =
  | { kind: 'browser' }
  | { kind: 'folder'; path: string }
  | { kind: 'server'; host: string };

export function readServerTag(_content: string | null): ServerTag | null {
  throw new Error('readServerTag lands in phase 2 lane b');
}
