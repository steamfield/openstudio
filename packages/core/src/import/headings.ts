/** Describes row-one heading problems and offers collision-free names on request. */
import { ImportRefusedError } from '../errors';
import type { Cell } from './types';

/** An import the author can retry with numbered headings, keeping every cell below them. */
export class HeadingError extends ImportRefusedError {
  constructor(
    message: string,
    readonly numbered: readonly (readonly Cell[])[],
  ) {
    super(message);
  }
}

/** The first occurrence keeps its name. Reserve even later headings before numbering copies. */
function numbered(headings: string[]) {
  const taken = new Set(headings);
  const next = new Map<string, number>();
  return headings.map((name, index) => {
    if (name && !next.has(name)) {
      next.set(name, 2);
      return name;
    }
    const base = name || `Column ${index + 1}`;
    let candidate = base;
    let suffix = next.get(base) ?? 2;
    while (taken.has(candidate)) candidate = `${base} ${suffix++}`;
    if (name) next.set(name, suffix);
    taken.add(candidate);
    return candidate;
  });
}

/**
 * Names each duplicate group and blank position before the author chooses a repair.
 * @throws {HeadingError} When a heading is missing or repeated.
 */
export function checkNames(headings: string[], cells: readonly (readonly Cell[])[]) {
  const positions = new Map<string, string[]>();
  for (const [index, heading] of headings.entries()) {
    const group = positions.get(heading) ?? [];
    group.push(String(index + 1));
    positions.set(heading, group);
  }
  const problems: string[] = [];
  const list = new Intl.ListFormat('en');
  for (const [name, columns] of positions) {
    if (name && columns.length === 1) continue;
    if (!name)
      problems.push(
        columns.length === 1
          ? `Column ${columns[0]} has no heading.`
          : `Columns ${list.format(columns)} have no headings.`,
      );
    else
      problems.push(
        `Columns ${list.format(columns)} are ${columns.length === 2 ? 'both ' : ''}called ${name}.`,
      );
  }
  if (problems.length)
    throw new HeadingError(`Row 1 is the header. ${problems.join(' ')}`, [
      numbered(headings),
      ...cells.slice(1),
    ]);
}
