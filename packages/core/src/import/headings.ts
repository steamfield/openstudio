/** Describes row-one heading problems and offers collision-free names on request. */
import { ImportRefusedError } from '../errors';
import type { Cell } from './types';

/** A repair the author can review before importing the remaining rows. */
export interface HeadingRepair {
  label: string;
  cells: readonly (readonly Cell[])[];
}

/** A header problem with one or more explicit ways to retry the import. */
export class HeadingError extends ImportRefusedError {
  readonly repairs: HeadingRepair[] = [];

  constructor(
    message: string,
    readonly numbered?: HeadingRepair['cells'],
    header?: HeadingRepair,
  ) {
    super(message);
    if (header) this.repairs.push(header);
    if (numbered) this.repairs.push({ label: 'Use numbered headings', cells: numbered });
  }
}

/** Only skip title lines when the first complete row names every column in the data below. */
export function headerBelowTitle(
  cells: HeadingRepair['cells'],
  reserved: ReadonlySet<string>,
): HeadingRepair | undefined {
  const filled = (cell: Cell) => String(cell ?? '').trim() !== '';
  const index = cells.findIndex((row) => row.filter(filled).length > 1);
  if (index < 1) return;
  const names = cells[index].map((cell) => String(cell ?? '').trim());
  if (
    names.some((name) => !name || reserved.has(name) || !/[\p{L}]/u.test(name)) ||
    new Set(names).size !== names.length
  )
    return;
  const data = cells.slice(index + 1).filter((row) => row.some(filled));
  if (!data.length || data.some((row) => row.length !== names.length)) return;
  return {
    label: `Use row ${index + 1} as headings and skip ${index} ${index === 1 ? 'row' : 'rows'}`,
    cells: cells.slice(index),
  };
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
export function checkNames(
  headings: string[],
  cells: readonly (readonly Cell[])[],
  reserved: ReadonlySet<string>,
) {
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
    throw new HeadingError(
      `Row 1 is the header. ${problems.join(' ')}`,
      [numbered(headings), ...cells.slice(1)],
      headerBelowTitle(cells, reserved),
    );
}
