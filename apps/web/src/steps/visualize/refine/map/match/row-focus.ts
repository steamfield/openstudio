/**
 * Where keyboard focus goes after a press removes the row that held it (Use, Leave off, Put
 * back, Sum, Average): to the next row's first control, else the previous row's, else the group's
 * heading, else, when the whole group went with it, the Match section's summary line. Without
 * this the pressed control leaves the page and focus falls to the document body.
 */
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

/** A row about to go, in its group: where focus should land once it has. */
interface Target {
  group: string;
  key: string | undefined;
}

/** What a group's rows and heading register, and what a press that removes a row reports. */
export interface RowFocus {
  /** Focus the named repair group after navigating here from Publish. */
  showGroup(group: string): void;
  /** A ref for the row named `key` in `group`. */
  rowRef(group: string, key: string): (element: HTMLElement | null) => void;
  /** A ref for `group`'s heading, which takes focus when the group has no rows left. */
  headingRef(group: string): (element: HTMLElement | null) => void;
  /**
   * Moves focus once the row `key` of `group` is gone: `keys` are the group's rows as shown, in
   * order. Call it after the press that removed the row applied.
   */
  rowRemoved(group: string, key: string | undefined, keys: readonly string[]): void;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]';

/** The row focus every Match group reads; groups outside a Match section move nothing. */
export const RowFocusContext = createContext<RowFocus>({
  showGroup: () => {},
  rowRef: () => () => {},
  headingRef: () => () => {},
  rowRemoved: () => {},
});

/** The row focus of the nearest Match section. */
export function useRowFocus(): RowFocus {
  return useContext(RowFocusContext);
}

/** The row next to `key` in `keys`, after it if there is one, else before it. */
function neighbour(keys: readonly string[], key: string | undefined): string | undefined {
  const at = key === undefined ? -1 : keys.indexOf(key);
  if (at === -1) return undefined;
  return keys[at + 1] ?? keys[at - 1];
}

/** The first control inside `element`, or `element` itself when it takes focus. */
function firstControl(element: HTMLElement): HTMLElement | null {
  return element.matches(FOCUSABLE) ? element : element.querySelector<HTMLElement>(FOCUSABLE);
}

/**
 * The Match section's row focus, and a ref for its summary line, the last place focus can land.
 * Focus moves in the render after the press, once the removed row is gone from the page.
 */
export function useRowFocusProvider(): {
  focus: RowFocus;
  summaryRef: (element: HTMLElement | null) => void;
} {
  const rows = useRef(new Map<string, HTMLElement>());
  const headings = useRef(new Map<string, HTMLElement>());
  const summary = useRef<HTMLElement | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const rowRef = useCallback(
    (group: string, key: string) => (element: HTMLElement | null) => {
      if (element) rows.current.set(`${group}\n${key}`, element);
      else rows.current.delete(`${group}\n${key}`);
    },
    [],
  );
  const headingRef = useCallback(
    (group: string) => (element: HTMLElement | null) => {
      if (element) headings.current.set(group, element);
      else headings.current.delete(group);
    },
    [],
  );
  const rowRemoved = useCallback(
    (group: string, key: string | undefined, keys: readonly string[]) =>
      setTarget({ group, key: neighbour(keys, key) }),
    [],
  );
  const summaryRef = useCallback((element: HTMLElement | null) => {
    summary.current = element;
  }, []);
  useLayoutEffect(() => {
    if (!target) return;
    setTarget(null);
    const row =
      target.key === undefined ? undefined : rows.current.get(`${target.group}\n${target.key}`);
    const landing =
      (row && firstControl(row)) ?? headings.current.get(target.group) ?? summary.current;
    landing?.focus();
  }, [target]);
  const focus = useMemo(
    () => ({
      rowRef,
      headingRef,
      rowRemoved,
      showGroup: (group: string) => setTarget({ group, key: undefined }),
    }),
    [rowRef, headingRef, rowRemoved],
  );
  return { focus, summaryRef };
}
