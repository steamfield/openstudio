import { onTestFinished } from 'vitest';
import type { Locator } from 'vitest/browser';

/** Records each visible Undo label once per transition, including the starting label. */
export function recordUndo(view: { root: Locator; read: () => { undo: string } }) {
  const labels: string[] = [];
  const record = () => {
    const label = view.read().undo;
    if (labels.at(-1) !== label) labels.push(label);
  };
  const observer = new MutationObserver(record);
  observer.observe(view.root.element(), {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
  onTestFinished(() => observer.disconnect());
  record();
  return { labels, record };
}
