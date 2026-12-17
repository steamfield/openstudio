/** Describe the source choices from the same pairs the replacement operation resolved. */
import type { StudioProject } from './project';
import { replacementTargets } from './replace-source';
import type { ReplacementInput } from './replacement-review';
import { tableOf } from './spec-kind';

function periods(name: string) {
  return (
    name
      .match(/(?<!\d)(?:1\d{3}|2\d{3})(?!\d)|\bQ[1-4]\b/gi)
      ?.map((value) => value.toUpperCase()) ?? []
  );
}

const units =
  /[$€£¥%°]|\b(?:USD|EUR|GBP|JPY|CAD|AUD|INR|percent(?:age)?|pct|kg|mg|g|lb|lbs|km|mi|ft|m|cm|mm|kmh|mph|kwh|mwh|kw|mw|litres?|liters?|hours?|minutes?|seconds?|thousands?|millions?|billions?)\b/gi;
const equivalents = new Map([
  ['$', 'USD'],
  ['€', 'EUR'],
  ['£', 'GBP'],
  ['¥', 'JPY'],
  ['PERCENT', '%'],
  ['PERCENTAGE', '%'],
  ['PCT', '%'],
  ['LBS', 'LB'],
]);

function unitTokens(name: string) {
  return name
    .toUpperCase()
    .match(units)
    ?.map((unit) => equivalents.get(unit) ?? unit)
    .join(' ');
}

/** Recognize explicit periods and common units. Ordinary aliases retain their local heading. */
export function headingChange(target: string, incoming: string): 'period' | 'unit' | undefined {
  if (target === incoming) return;
  if (periods(target).join(' ') !== periods(incoming).join(' ')) return 'period';
  if (unitTokens(target) !== unitTokens(incoming)) return 'unit';
}

/** Keep delimiters in a supplied heading or ID distinct from the structure of a code. */
export function codePart(name: string) {
  return name.replace(/[%:<@\r\n]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
}

function authoredPeriods({ spec, sequence }: StudioProject) {
  const text: unknown[] = [
    spec.chrome,
    sequence?.annotations,
    sequence?.steps.map((step) => step.name),
  ];
  if ('annotations' in spec) text.push(spec.annotations);
  return new Set(periods(JSON.stringify(text)));
}

/** Only sample incoming fields that feed visible columns. Omit any unused or withheld row label. */
function sample(imported: ReplacementInput['imported'], field: string, label: string | undefined) {
  const row = imported.rows[0];
  if (!row) return;
  const cell = (name: string) => {
    const value = row[name];
    return typeof value === 'number'
      ? value.toLocaleString('en-US', { maximumSignificantDigits: 17 })
      : JSON.stringify(String(value ?? '').slice(0, 80)).slice(1, -1);
  };
  return `Sample from ${field}: ${label && label !== field ? `${cell(label)} · ` : ''}${cell(field)}.`;
}

/** Return only the decisions the caller is allowed to see, in source order. */
export function reviewFields(
  before: StudioProject,
  input: ReplacementInput,
  agent: boolean,
  privateNames: Set<string>,
) {
  const { imported, mapping, renameMapped = [], keepExtra = [] } = input;
  const { paired, repairs } = replacementTargets(before, imported, mapping);
  const pending = !paired.length && !!tableOf(before.spec);
  const columns = Object.keys(imported.fields);
  const used = new Set(keepExtra);
  const matched: string[] = [];
  const removed: string[] = [];
  const notices: string[] = [];
  const codes: string[] = [];
  const prose = authoredPeriods(before);
  const rename = new Set(renameMapped);
  const visible = (name: string) => !privateNames.has(name);
  const pairs = [...paired, ...repairs];
  const label = pairs.find(
    ([target, from]) =>
      from && visible(target) && visible(from) && imported.fields[from] === 'text',
  )?.[1];
  const samples: string[] = [];
  for (const [index, [target, from]] of pairs.entries()) {
    if (!from) continue;
    used.add(from);
    if (target === from) {
      if (visible(target)) matched.push(target);
      continue;
    }
    const change = headingChange(target, from);
    const hidden = !visible(target) || !visible(from);
    if (change) {
      const action = rename.has(target) ? 'rename-' : '';
      const pair = hidden ? `@withheld-${index}` : `${codePart(target)}<-${codePart(from)}`;
      codes.push(`${action}${change}:${pair}`);
    }
    if (hidden) {
      if (change)
        notices.push(
          'A withheld column changes period or unit. Ask the author to check the mapping.',
        );
      continue;
    }
    if (agent && change) {
      const line = sample(imported, from, label);
      if (line) samples.push(line);
    }
    if (rename.has(target)) notices.push(`Rename ${target} to ${from}.`);
    else if (agent || change) notices.push(`Values from ${from} will appear under ${target}.`);
    for (const year of periods(target)) {
      if (prose.has(year) && !periods(from).includes(year))
        notices.push(`Review ${year} in the chart text. It will stay unchanged.`);
    }
  }
  const ignored = pending ? [] : columns.filter((name) => !used.has(name) && visible(name));
  if (ignored.length)
    notices.push(
      `Ignored incoming columns: ${ignored.join(', ')}.${agent ? ' Use keepExtra to retain them in Data.' : ''}`,
    );
  const kept = keepExtra.filter(visible);
  if (kept.length) notices.push(`Kept in Data only: ${kept.join(', ')}.`);
  const policy = before.published;
  for (const [index, [field, from]] of paired.entries()) {
    if (from) continue;
    if (visible(field)) removed.push(field);
    const key = visible(field) ? codePart(field) : `@withheld-${index}`;
    if (Array.isArray(policy?.columns) && policy.columns.includes(field))
      codes.push(`published:${key}`);
    if (policy?.getTheData?.includes(field)) codes.push(`getTheData:${key}`);
    if (before.geography?.match?.columns.includes(field)) codes.push(`match:${key}`);
  }
  if (removed.length) notices.push(`Removed columns: ${removed.join(', ')}.`);
  const headings = pending ? columns.filter(visible) : matched;
  const lines = agent && headings.length ? [`Matched columns: ${headings.join(', ')}.`] : [];
  return { lines: [...lines, ...samples], notices: [...new Set(notices)], codes };
}
