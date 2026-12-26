/**
 * Outlines a DuckDB SELECT for display on a data plan: the datasets it reads, its filters,
 * grouping, ordering and row limit, as written in the query. Display only; it never validates SQL.
 *
 * The first statement is cut into tokens (see `sql-tokens.ts`), the tokens are grouped into
 * clauses at parenthesis depth 0, and each clause is read for the part the outline reports.
 */

import type { QueryParam } from '../assistant/find-data';
import { isWord, type Token, tokenizeFirstStatement } from './sql-tokens';

/** The parts of a query an author checks before accepting its result, each as written in the SQL. */
export interface QueryOutline {
  /** Every `provider/dataset` (or `provider/dataset:view`) the query reads, in order, without quotes. */
  sources: string[];
  /**
   * The outermost query's WHERE and HAVING conditions, split on top-level AND. A clause with a
   * top-level OR is one condition; a UNION, INTERSECT or EXCEPT query has none.
   */
  filters: string[];
  /** The outermost query's GROUP BY items; none for a UNION, INTERSECT or EXCEPT query. */
  grouping: string[];
  /** The outermost query's ORDER BY items. */
  ordering: string[];
  /** The outermost query's numeric LIMIT, when it has one. */
  limit?: number;
}

type Clause =
  | 'select'
  | 'from'
  | 'where'
  | 'having'
  | 'groupBy'
  | 'orderBy'
  | 'limit'
  | 'setOperation'
  | 'other';

/** A clause keyword and the tokens up to the next clause keyword at depth 0. */
interface Section {
  clause: Clause;
  tokens: Token[];
}

const DATASET_REF = /^[\w-]+\/[\w.-]+(:[\w-]+)?$/;

/** Words that start a clause. Those mapped to `other` only end the clause before them. */
const CLAUSE_WORDS: Record<string, Clause> = {
  select: 'select',
  from: 'from',
  where: 'where',
  having: 'having',
  limit: 'limit',
  union: 'setOperation',
  intersect: 'setOperation',
  except: 'setOperation',
  with: 'other',
  offset: 'other',
  qualify: 'other',
  window: 'other',
};

/** Words that end a FROM list at their depth: every clause word but FROM, plus GROUP and ORDER. */
const FROM_LIST_ENDERS = new Set(
  [...Object.keys(CLAUSE_WORDS), 'group', 'order'].filter((word) => word !== 'from'),
);

/**
 * Outlines `sql`, ignoring string literals, comments and anything after the first statement's
 * semicolon. Text that isn't a SELECT or WITH query outlines to empty lists. Filter placeholders
 * use their position in the whole statement to display any supplied parameter values.
 */
export function outlineQuery(sql: string, params?: readonly QueryParam[]): QueryOutline {
  const tokens = tokenizeFirstStatement(sql);
  const bindings = new Map<Token, QueryParam>();
  let index = 0;
  for (const token of tokens) {
    if (token.kind !== 'operator' || token.text !== '?') continue;
    const value = params?.[index++];
    if (value !== undefined) bindings.set(token, value);
  }
  const outline: QueryOutline = { sources: [], filters: [], grouping: [], ordering: [] };
  if (!startsLikeQuery(tokens)) return outline;

  outline.sources = sourcesOf(tokens);
  const sections = splitIntoSections(tokens);
  // In a set operation only the clauses after the last branch's keyword apply to the whole result.
  const lastSetOperation = sections.findLastIndex(({ clause }) => clause === 'setOperation');
  const isSetOperation = lastSetOperation !== -1;
  for (const { clause, tokens: body } of sections.slice(lastSetOperation + 1)) {
    if ((clause === 'where' || clause === 'having') && !isSetOperation)
      outline.filters.push(...conditionsOf(body, bindings));
    if (clause === 'groupBy' && !isSetOperation)
      outline.grouping.push(
        ...splitOutside(body, isComma).map((tokens) => render(tokens, bindings)),
      );
    if (clause === 'orderBy')
      outline.ordering.push(
        ...splitOutside(body, isComma).map((tokens) => render(tokens, bindings)),
      );
    if (clause === 'limit') outline.limit = limitOf(body, bindings) ?? outline.limit;
  }
  return outline;
}

function startsLikeQuery(tokens: Token[]): boolean {
  const first = tokens[0];
  if (first?.kind !== 'word') return false;
  const word = first.text.toLowerCase();
  return word === 'select' || word === 'with';
}

// Sources

interface WithClause {
  declaring: boolean;
  names: Set<string>;
}

/**
 * Every dataset named right after FROM or JOIN, or after a comma in a FROM list, at any depth,
 * once each in first-seen order.
 */
function sourcesOf(tokens: Token[]): string[] {
  const sources = new Set<string>();
  const fromListDepths = new Set<number>();
  const ctes = new Map<number, WithClause>();
  tokens.forEach((token, index) => {
    trackCommonTables(ctes, tokens, index);
    trackFromList(fromListDepths, token);
    if (!startsTableReference(token, fromListDepths)) return;
    const next = tokens[index + 1];
    const ref = next && datasetRefOf(next);
    if (ref && ![...ctes.values()].some(({ names }) => names.has(ref.toLowerCase())))
      sources.add(ref);
  });
  return [...sources];
}

/**
 * A WITH name can look like a dataset. It shadows that name until the containing query ends.
 * Only declarations at the start of a WITH list or after a comma can introduce one.
 */
function trackCommonTables(ctes: Map<number, WithClause>, tokens: Token[], index: number) {
  const token = tokens[index];
  const { depth } = token;
  if (token.kind === 'close') ctes.delete(depth + 1);
  const starts = isWord(token, 'with');
  if (starts) ctes.set(depth, { declaring: true, names: new Set() });
  const clause = ctes.get(depth);
  if (!clause?.declaring) return;
  if (isWord(token, 'select')) clause.declaring = false;
  if (!starts && token.kind !== 'comma') return;
  const next = tokens[index + 1];
  const alias = next && isWord(next, 'recursive') ? tokens[index + 2] : next;
  const name = alias && datasetRefOf(alias);
  if (name) clause.names.add(name.toLowerCase());
}

/** Records which parenthesis depths are inside a FROM list after `token`. */
function trackFromList(fromListDepths: Set<number>, token: Token): void {
  if (token.kind === 'open') fromListDepths.delete(token.depth + 1);
  if (isWord(token, 'from')) fromListDepths.add(token.depth);
  else if (token.kind === 'word' && FROM_LIST_ENDERS.has(token.text.toLowerCase()))
    fromListDepths.delete(token.depth);
}

function startsTableReference(token: Token, fromListDepths: Set<number>): boolean {
  if (isWord(token, 'from') || isWord(token, 'join')) return true;
  return token.kind === 'comma' && fromListDepths.has(token.depth);
}

function datasetRefOf(token: Token): string | null {
  if (token.kind === 'word') return DATASET_REF.test(token.text) ? token.text : null;
  if (token.kind !== 'quoted') return null;
  const name = token.text.slice(1, -1);
  return DATASET_REF.test(name) ? name : null;
}

// Clauses

/** The clause a depth-0 keyword at `index` starts and how many tokens the keyword takes. */
function clauseStartingAt(
  tokens: Token[],
  index: number,
): { clause: Clause; length: number } | null {
  const token = tokens[index];
  if (token.depth !== 0 || token.kind !== 'word') return null;
  const word = token.text.toLowerCase();
  const followedByBy = tokens[index + 1] !== undefined && isWord(tokens[index + 1], 'by');
  if (word === 'group' && followedByBy) return { clause: 'groupBy', length: 2 };
  if (word === 'order' && followedByBy) return { clause: 'orderBy', length: 2 };
  const clause = CLAUSE_WORDS[word];
  return clause ? { clause, length: 1 } : null;
}

function splitIntoSections(tokens: Token[]): Section[] {
  const sections: Section[] = [];
  let index = 0;
  while (index < tokens.length) {
    const start = clauseStartingAt(tokens, index);
    if (start) {
      sections.push({ clause: start.clause, tokens: [] });
      index += start.length;
    } else {
      sections.at(-1)?.tokens.push(tokens[index]);
      index += 1;
    }
  }
  return sections;
}

function limitOf(body: Token[], bindings: ReadonlyMap<Token, QueryParam>): number | undefined {
  if (body.length !== 1) return undefined;
  const token = body[0];
  const value = bindings.has(token)
    ? bindings.get(token)
    : /^\d+$/.test(token.text)
      ? Number(token.text)
      : undefined;
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
}

// Conditions

/** A WHERE or HAVING body as conditions: split on top-level AND, or whole when it has a top-level OR. */
function conditionsOf(body: Token[], bindings: ReadonlyMap<Token, QueryParam>): string[] {
  const topLevel = topLevelTokens(body);
  const hasTopLevelOr = body.some((token) => topLevel.has(token) && isWord(token, 'or'));
  if (hasTopLevelOr) return [render(body, bindings)];
  return splitOutside(body, andSeparator(topLevel)).map((tokens) => render(tokens, bindings));
}

/** The tokens outside every parenthesis and every CASE ... END, where AND and OR join conditions. */
function topLevelTokens(body: Token[]): Set<Token> {
  const topLevel = new Set<Token>();
  let caseDepth = 0;
  for (const token of body) {
    if (token.depth !== 0) continue;
    if (isWord(token, 'case')) caseDepth += 1;
    if (caseDepth === 0) topLevel.add(token);
    if (isWord(token, 'end')) caseDepth = Math.max(0, caseDepth - 1);
  }
  return topLevel;
}

/** A separator test for top-level AND that skips the AND belonging to a BETWEEN. */
function andSeparator(topLevel: Set<Token>): (token: Token) => boolean {
  let betweenOpen = false;
  return (token) => {
    if (!topLevel.has(token)) return false;
    if (isWord(token, 'between')) betweenOpen = true;
    if (!isWord(token, 'and')) return false;
    if (!betweenOpen) return true;
    betweenOpen = false;
    return false;
  };
}

// Splitting and rendering

function isComma(token: Token): boolean {
  return token.depth === 0 && token.kind === 'comma';
}

/** Splits at each separator token, dropping the separators and any empty parts. */
function splitOutside(tokens: Token[], isSeparator: (token: Token) => boolean): Token[][] {
  const parts: Token[][] = [[]];
  for (const token of tokens) {
    if (isSeparator(token)) parts.push([]);
    else parts[parts.length - 1].push(token);
  }
  return parts.filter((part) => part.length > 0);
}

/** The tokens as one line: a single space wherever the SQL had whitespace or a comment. */
function render(tokens: Token[], bindings?: ReadonlyMap<Token, QueryParam>): string {
  return tokens
    .map((token, index) => {
      const value = bindings?.get(token);
      const text = value === undefined ? token.text : renderParam(value);
      return index > 0 && token.spaceBefore ? ` ${text}` : text;
    })
    .join('');
}

function renderParam(value: QueryParam): string {
  if (value === null) return 'NULL';
  if (typeof value === 'string') return `'${value.replaceAll("'", "''")}'`;
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return String(value);
}
