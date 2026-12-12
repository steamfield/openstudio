/** Real browser Files with the file-entry metadata a native OS drag supplies. */
import type { Locator } from 'vitest/browser';
import type { Studio } from './visualize-step';

/** Drops a file on the new chart chooser. */
export async function dropImport(studio: Studio, file: File) {
  await drag(
    studio.getByRole('button', { name: 'Choose a file', exact: true }),
    'drop',
    fileTransfer(file),
  );
}

export function fileTransfer(...files: File[]): DataTransfer {
  const data = new DataTransfer();
  for (const file of files) data.items.add(file);
  // Chromium creates a new item wrapper on each native list access. Keep the wrappers
  // with their OS-only file-entry metadata stable for React Aria's drop reader.
  const items = Array.from(data.items);
  for (const item of items)
    Object.defineProperty(item, 'webkitGetAsEntry', {
      value: () => ({ isFile: true, isDirectory: false, name: item.getAsFile()?.name }),
    });
  Object.defineProperty(data, 'items', { value: items });
  Object.defineProperty(data, 'effectAllowed', { value: 'all' });
  return data;
}

/** Delivers a native drag to the named target, inside its bounds. */
export async function drag(target: Locator, type: string, data: DataTransfer): Promise<void> {
  const element = await target.findElement();
  const rect = element.getBoundingClientRect();
  const clientX = rect.x + Math.min(8, rect.width / 2);
  const clientY = rect.y + Math.min(8, rect.height / 2);
  const hit = document.elementFromPoint(clientX, clientY);
  const destination = hit && element.contains(hit) ? hit : element;
  destination.dispatchEvent(
    new DragEvent(type, {
      bubbles: true,
      cancelable: true,
      dataTransfer: data,
      clientX,
      clientY,
    }),
  );
}
