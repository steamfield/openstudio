import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';

/** Every heading, link, button, input and code block of the Editor panel, with its role, name and value. */
export function read(root: Element) {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!panel) throw new Error('No Editor panel');
  return [...panel.querySelectorAll<HTMLElement>('h3,a[href],button,input,pre')].map((element) => {
    const input = element instanceof HTMLInputElement;
    const described = element.getAttribute('aria-describedby');
    return {
      role: element.getAttribute('role') ?? (input ? element.type : element.tagName.toLowerCase()),
      name: (
        element.getAttribute('aria-label') ??
        (input ? element.labels?.[0]?.textContent : element.textContent) ??
        ''
      ).trim(),
      value: described
        ? document.getElementById(described)?.textContent
        : input
          ? ['radio', 'checkbox'].includes(element.type)
            ? element.checked
            : element.value
          : (element.getAttribute('aria-current') ?? element.getAttribute('aria-expanded') ?? ''),
    };
  });
}

/** Reads the Editor panel from `element` as the server renders it, before any hydration. */
export function server(element: ReactElement) {
  const root = document.createElement('div');
  root.innerHTML = renderToString(element);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}
