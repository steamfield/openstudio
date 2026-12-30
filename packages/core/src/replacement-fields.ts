/** Describe the source choices from the same pairs the replacement operation resolved. */

import type { StudioProject } from './project';
import { replacementTargets } from './replace-source';
import type { ReplacementInput } from './replacement-review';
import { placeColumnsOf } from './shipped-map-columns';
import { tableOf } from './spec-kind';

function periods(name: string) {
  return (
    name
      .match(/(?<!\d)(?:18|19|20|21)\d{2}(?!\d)|\bQ[1-4]\b/gi)
      ?.map((value) => value.toUpperCase()) ?? []
  );
}

const units =
  /°[CF]|[$€£¥%°]|\b(?:USD|EUR|GBP|JPY|CAD|AUD|INR|percent(?:age)?|pct|kg|mg|lb|lbs|km|mi|ft|cm|mm|kmh|mph|kwh|mwh|kw|mw|litres?|liters?|hours?|minutes?|seconds?|thousands?|millions?|billions?)\b|(?<=[([\d])[MG]\b/gi;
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
    .replace(/([([\d])\s+([MG])\b/g, '$1$2')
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
  // Dates in a point predicate, annotation anchor or source URL aren't reader-facing prose.
  const text: (string | undefined)[] = [];
  for (const entry of Object.values(spec.chrome ?? {})) {
    if (typeof entry === 'string') text.push(entry);
    else if (entry && typeof entry === 'object') text.push(entry.text);
  }
  const notes = [
    ...('annotations' in spec ? (spec.annotations ?? []) : []),
    ...(sequence?.annotations ?? []),
  ];
  for (const note of notes) {
    if (note.type === 'text') text.push(note.text, note.subtitle);
    else text.push(note.label);
  }
  if (!('type' in spec)) {
    for (const axis of [spec.encoding.x?.axis, spec.encoding.y?.axis])
      if (axis) text.push(axis.title);
  }
  if (sequence) text.push(...sequence.steps.map((step) => step.name));
  return new Set(periods(text.join(' ')));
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

interface FieldDecision {
  target: string;
  from: string;
  index: number;
  hidden: boolean;
  rename: boolean;
  change?: 'period' | 'unit';
  published?: boolean;
  offered?: boolean;
  place?: boolean;
}

/** Codes bind the decision to its destination. Hidden names use their position in the pinned source. */
function fieldCodes(fields: FieldDecision[]) {
  const codes: string[] = [];
  for (const { target, from, hidden, change, rename, index, published, offered, place } of fields) {
    const key = hidden ? `@withheld-${index}` : codePart(target);
    if (change) {
      const pair = hidden ? key : `${key}<-${codePart(from)}`;
      codes.push(`${rename ? 'rename-' : ''}${change}:${pair}`);
    }
    if (published) codes.push(`published:${key}`);
    if (offered) codes.push(`getTheData:${key}`);
    if (place) codes.push(`match:${key}`);
  }
  return codes;
}

function aliasNotices(before: StudioProject, fields: FieldDecision[], agent: boolean) {
  const notices: string[] = [];
  const prose = authoredPeriods(before);
  for (const { target, from, change, hidden, rename } of fields) {
    if (!from || target === from) continue;
    if (hidden) {
      if (change)
        notices.push(
          'A withheld column changes period or unit. Ask the author to check the mapping.',
        );
      continue;
    }
    if (rename) notices.push(`Rename ${target} to ${from}.`);
    else if (agent || change) notices.push(`Values from ${from} will appear under ${target}.`);
    for (const year of periods(target)) {
      if (prose.has(year) && !periods(from).includes(year))
        notices.push(`Review ${year} in the chart text. It will stay unchanged.`);
    }
  }
  return notices;
}

function removedNotices(before: StudioProject, fields: FieldDecision[]) {
  const removed = fields.filter((f) => !f.from);
  const names = removed.filter((f) => !f.hidden).map((f) => f.target);
  const notices = names.length ? [`Removed columns: ${names.join(', ')}.`] : [];
  for (const { target, hidden, published, offered, place } of removed) {
    if (hidden && before.columns?.[target]?.hidden)
      notices.push(`${target} was not in the new data and was removed.`);
    if (published)
      notices.push(
        hidden
          ? 'A withheld column will leave the published selection.'
          : `${target} will no longer be in the published data.`,
      );
    if (offered)
      notices.push(`${hidden ? 'A withheld column' : target} will no longer be in Get the data.`);
    if (place)
      notices.push(
        hidden
          ? 'The map will lose a withheld match column.'
          : `The map will lose its ${target} match column.`,
      );
  }
  return notices;
}

function fieldDecisions(before: StudioProject, input: ReplacementInput, privateNames: Set<string>) {
  const { imported, mapping, renameMapped } = input;
  const { paired, repairs } = replacementTargets(before, imported, mapping);
  const policy = before.published;
  const places = placeColumnsOf(before);
  const fields: FieldDecision[] = [...paired, ...repairs].flatMap(([target, from], index) => {
    if (!from && index >= paired.length) return [];
    return [
      {
        index,
        target,
        from,
        hidden: privateNames.has(target) || privateNames.has(from),
        rename: !!renameMapped?.includes(target),
        change: from ? headingChange(target, from) : undefined,
        published: !from && Array.isArray(policy?.columns) && policy.columns.includes(target),
        offered: !from && policy?.getTheData?.includes(target),
        place: !from && places.includes(target),
      },
    ];
  });
  return { fields, pending: !paired.length && !!tableOf(before.spec) };
}

/** Return the visible choices in source order and every consequence that requires confirmation. */
export function reviewFields(
  before: StudioProject,
  input: ReplacementInput,
  agent: boolean,
  privateNames: Set<string>,
) {
  const { imported, keepExtra = [] } = input;
  const { fields, pending } = fieldDecisions(before, input, privateNames);
  const visible = fields.filter((field) => !field.hidden);
  const columns = Object.keys(imported.fields).filter((field) => !privateNames.has(field));
  const matched = pending
    ? columns
    : visible.filter((f) => f.from === f.target).map((f) => f.target);
  const lines: string[] = [];
  if (agent) {
    if (matched.length) lines.push(`Matched columns: ${matched.join(', ')}.`);
    const label = visible.find((f) => f.from && imported.fields[f.from] === 'text')?.from;
    for (const { change, from } of visible) {
      if (!change) continue;
      const line = sample(imported, from, label);
      if (line) lines.push(line);
    }
  }
  const notices = aliasNotices(before, fields, agent);
  const used = new Set([...keepExtra, ...fields.map((f) => f.from)]);
  const ignored = pending ? [] : columns.filter((name) => !used.has(name));
  if (ignored.length)
    notices.push(
      `Ignored incoming columns: ${ignored.join(', ')}.${agent ? ' Use keepExtra to retain them in Data.' : ''}`,
    );
  const kept = keepExtra.filter((name) => !privateNames.has(name));
  if (kept.length) notices.push(`Kept in Data only: ${kept.join(', ')}.`);
  notices.push(...removedNotices(before, fields));
  return { lines, notices: [...new Set(notices)], codes: fieldCodes(fields) };
}
