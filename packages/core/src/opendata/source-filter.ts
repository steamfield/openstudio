/** Reads a conservative subset of direct OpenData WHERE conditions as calendar constraints. */
import type { QueryParam } from '../assistant/find-data';
import type { DataOrigin } from '../project-format/types';
import { calendar, constrain, intersection, type Limits, timeField } from './source-coverage';
import type { PeriodFact } from './source-facts';
import { isWord, type Token, tokenize } from './sql-tokens';

const ambiguous: PeriodFact = { kind: 'unavailable', reason: 'ambiguous' };
const absent: PeriodFact = { kind: 'unavailable', reason: 'notStated' };
const indirect = new Set([
  'select',
  'from',
  'with',
  'join',
  'union',
  'intersect',
  'except',
  'pivot',
  'unpivot',
]);
const terminators = new Set(['GROUP', 'ORDER', 'LIMIT', 'OFFSET', 'HAVING', 'QUALIFY', 'WINDOW']);

function identifier(token: Token): string {
  if (token.kind === 'quoted') return token.text.slice(1, -1);
  return token.kind === 'word' ? token.text : '';
}

function singleSelect(tokens: Token[], from: number) {
  let depth = 0;
  for (const [index, token] of tokens.entries()) {
    if (token.kind === 'open') depth++;
    if (token.kind === 'close') depth--;
    if (depth < 0) return false;
    if (token.kind === 'semicolon' || (token.kind === 'word' && token.text.includes('$')))
      return false;
    if (
      index !== 0 &&
      index !== from &&
      token.kind === 'word' &&
      indirect.has(token.text.toLowerCase())
    )
      return false;
    // DuckDB allows SELECT aliases (even without AS) in WHERE.
    if (
      index < from &&
      token.depth === 0 &&
      timeField(identifier(token)) &&
      index > 1 &&
      tokens[index - 1].kind !== 'comma'
    )
      return false;
  }
  return depth === 0;
}

function directWhere(tokens: Token[], datasets: string[]): Token[] | undefined {
  const from = tokens.findIndex((t) => isWord(t, 'from'));
  if (from < 2 || !isWord(tokens[0], 'select') || tokens[from].depth !== 0 || !tokens[from + 1])
    return;
  const dataset = identifier(tokens[from + 1]);
  if (
    datasets.length !== 1 ||
    !/^[\w-]+\/[\w.-]+(:[\w-]+)?$/.test(dataset) ||
    dataset.split(':')[0] !== datasets[0]
  )
    return;
  if (!singleSelect(tokens, from)) return;
  const start = from + 2;
  if (start === tokens.length) return [];
  if (!isWord(tokens[start], 'where')) return;
  const body = tokens.slice(start + 1);
  const end = body.findIndex(
    (t) => !t.depth && t.kind === 'word' && terminators.has(t.text.toUpperCase()),
  );
  return end < 0 ? body : body.slice(0, end);
}

function conditions(body: Token[]): Token[][] | undefined {
  const parts: Token[][] = [[]];
  let between = false;
  for (const token of body) {
    // The outline tokenizer keeps hyphens inside words for dataset names.
    if (token.kind === 'word' && /^(?:or|case)\b/i.test(token.text)) return;
    if (!token.depth && isWord(token, 'between')) between = true;
    if (!token.depth && isWord(token, 'and')) {
      if (!between) {
        parts.push([]);
        continue;
      }
      between = false;
    }
    parts[parts.length - 1].push(token);
  }
  if (between || parts.some((part) => !part.length)) return;
  return parts;
}

function bind(tokens: Token[], params: QueryParam[]) {
  let index = 0;
  const bindings = new Map<Token, QueryParam>();
  for (const token of tokens) {
    if (token.text === '?') bindings.set(token, params[index++]);
  }
  return index === params.length ? bindings : undefined;
}

function literal(token: Token, bindings: Map<Token, QueryParam>): string | null {
  if (token.kind === 'word' && !/^\d{4}$/.test(token.text)) return null;
  const value =
    token.text === '?'
      ? bindings.get(token)
      : token.kind === 'string'
        ? token.text.slice(1, -1)
        : token.kind === 'word'
          ? token.text
          : null;
  if (token.kind === 'string' && !token.text.endsWith("'")) return null;
  const date = calendar(value);
  return date && (date.length === 4 || date.length === 10) ? date : null;
}

function restrictValues(limits: Limits, values: string[]) {
  const previous = limits.values;
  limits.values = new Set(previous ? values.filter((value) => previous.has(value)) : values);
}

function applyCondition(
  tokens: Token[],
  bindings: Map<Token, QueryParam>,
  limits: Limits,
): boolean {
  const [, op, ...rest] = tokens;
  if (!op || !rest.length) return false;
  const list = isWord(op, 'in');
  if (list && (rest[0].kind !== 'open' || rest.at(-1)?.kind !== 'close')) return false;
  const body = list ? rest.slice(1, -1) : rest;
  const values: string[] = [];
  for (let i = 0; i < body.length; i++) {
    if (i % 2 === 1) {
      if (list ? body[i].kind !== 'comma' : !isWord(body[i], 'and')) return false;
      continue;
    }
    const value = literal(body[i], bindings);
    if (!value) return false;
    values.push(value);
  }
  if (body.length % 2 !== 1) return false;
  const [first, second] = values;
  if (list || (op.text === '=' && values.length === 1)) restrictValues(limits, values);
  else if (isWord(op, 'between') && values.length === 2) {
    constrain(limits, 'lower', first, true);
    constrain(limits, 'upper', second, true);
  } else if (values.length === 1 && ['<', '<=', '>', '>='].includes(op.text)) {
    constrain(limits, op.text.startsWith('>') ? 'lower' : 'upper', first, op.text.endsWith('='));
  } else return false;
  return true;
}

/** Reads only a single named time field. An unsupported use of that field invalidates the claim. */
export function filterPeriod(origin: DataOrigin, accepted: boolean): PeriodFact {
  const tokens = tokenize(origin.sql);
  if (tokens.at(-1)?.kind === 'semicolon') tokens.pop();
  const bindings = bind(tokens, origin.params);
  const body = directWhere(tokens, origin.datasets);
  if (!bindings || !body) return ambiguous;
  if (!body.length) return absent;
  const parts = conditions(body);
  if (!parts) return ambiguous;
  const limits: Limits = {};
  let field: string | undefined;
  let precision: number | undefined;
  for (const part of parts) {
    const condition = part.filter(
      (token, i) => !(isWord(token, 'date') && part[i + 1]?.kind === 'string'),
    );
    if (!condition.some((token) => timeField(identifier(token).split('.').at(-1) ?? ''))) continue;
    const name = identifier(condition[0]);
    if (!timeField(name) || (field && field.toLowerCase() !== name.toLowerCase())) return ambiguous;
    field = name;
    for (const token of condition.slice(2)) {
      const date = literal(token, bindings);
      if (!date) continue;
      if (precision && date.length !== precision) return ambiguous;
      precision = date.length;
    }
    if (!applyCondition(condition, bindings, limits)) return ambiguous;
  }
  return field ? intersection(field, limits, accepted) : absent;
}
