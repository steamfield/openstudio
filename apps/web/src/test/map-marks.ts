/**
 * Finds a map's symbols in the editor's tests. OpenChart 9.14 gives a symbol (`circle` or `path`
 * with class `oc-map-point`) an `aria-label` but no role, while a region is a `listitem` with the
 * same name; so a symbol can be told from the region it stands on only by its class. This is the
 * one place the web tests query a symbol by class.
 */
import type { Locator } from 'vitest/browser';
import { page } from 'vitest/browser';

/** The class OpenChart gives each symbol, which has no role to query by. */
const SYMBOL_CLASS = 'oc-map-point';

/** The symbol named `name` inside `scope`, as a locator. @throws Error when there is none. */
export async function symbolNamed(scope: Locator, name: string): Promise<Locator> {
  const labelled = scope.getByLabelText(name, { exact: true });
  await labelled.first().findElement();
  const symbol = labelled.elements().find((element) => element.classList.contains(SYMBOL_CLASS));
  if (!symbol) throw new Error(`The map has no symbol named ${name}.`);
  return page.elementLocator(symbol);
}

/** The accessible names of every symbol inside `scope`, in drawing order. */
export function symbolNames(scope: Locator): (string | null)[] {
  return [...scope.element().querySelectorAll(`.${SYMBOL_CLASS}`)].map((symbol) =>
    symbol.getAttribute('aria-label'),
  );
}
