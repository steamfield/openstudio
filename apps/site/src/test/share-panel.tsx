import type { ComponentType, ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { DemoRenderOptions } from '../demo/test/describe-demo';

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

/** Mounts a sharing walkthrough and rebuilds it with the same reader options. */
export async function shareView(
  Component: ComponentType<DemoRenderOptions>,
  title: string,
  { autoplay = false, label, timing, script }: DemoRenderOptions,
) {
  const group = `Walkthrough: ${title}`;
  const index = page.getByRole('group', { name: group, exact: true }).elements().length;
  const wrapper = (auto: boolean) => (
    <Component autoplay={auto} label={label} timing={timing} script={script} />
  );
  const rendered = await render(wrapper(autoplay));
  return {
    root: page.getByRole('group', { name: group, exact: true }).nth(index),
    unmount: rendered.unmount,
    rebuild: () => rendered.rerender(wrapper(!autoplay)),
  };
}
