/**
 * Outlines a DuckDB SELECT for display on a data plan: the datasets it reads, its filters,
 * grouping, ordering and row limit, as written in the query. Display only; it never validates SQL.
 *
 * The query is cut into tokens (strings, quoted names and comments can't be mistaken for
 * keywords), the tokens are grouped into clauses at parenthesis depth 0, and each clause is read
 * for the part the outline reports.
 */

/** The parts of a query an author checks before accepting its result, each as written in the SQL. */
export interface QueryOutline {
  /** Every `provider/dataset` (or `provider/dataset:view`) the query reads, in order, without quotes. */
  sources: string[];
  /** The outermost query's WHERE and HAVING conditions, split on top-level AND. */
  filters: string[];
  /** The outermost query's GROUP BY items. */
  grouping: string[];
  /** The outermost query's ORDER BY items. */
  ordering: string[];
  /** The outermost query's numeric LIMIT, when it has one. */
  limit?: number;
}

type TokenKind = 'word' | 'string' | 'quoted' | 'open' | 'close' | 'comma' | 'operator';

interface Token {
  kind: TokenKind;
  text: string;
  /** Parenthesis depth: 0 for the outermost query. An opening or closing parenthesis has the depth outside it. */
  depth: number;
  /** Whether whitespace or a comment came before this token in the SQL. */
  spaceBefore: boolean;
}

type Clause = 'select' | 'from' | 'where' | 'having' | 'groupBy' | 'orderBy' | 'limit' | 'other';

/** A clause keyword and the tokens up to the next clause keyword at depth 0. */
interface Section {
  clause: Clause;
  tokens: Token[];
}

const WORD_CHARACTER = /[\w$./:-]/;
const OPERATOR_CHARACTER = /[^\s\w$./:'"(),-]/;
const DATASET_REF = /^[\w-]+\/[\w.-]+(:[\w-]+)?$/;

/** Words that start a clause. Those mapped to `other` only end the clause before them. */
const CLAUSE_WORDS: Record<string, Clause> = {
  select: 'select',
  from: 'from',
  where: 'where',
  having: 'having',
  limit: 'limit',
  with: 'other',
  union: 'other',
  intersect: 'other',
  except: 'other',
  offset: 'other',
  qualify: 'other',
  window: 'other',
};

/**
 * Outlines `sql`, ignoring string literals and comments. Text that isn't a SELECT or WITH query
 * outlines to empty lists.
 */
export function outlineQuery(sql: string): QueryOutline {
  const tokens = tokenize(sql);
  const outline: QueryOutline = { sources: [], filters: [], grouping: [], ordering: [] };
  if (!startsLikeQuery(tokens)) return outline;

  outline.sources = sourcesOf(tokens);
  const sections = splitIntoSections(tokens);
  for (const { clause, tokens: body } of sections) {
    if (clause === 'where' || clause === 'having')
      outline.filters.push(...splitOutside(body, andSeparator()).map(render));
    if (clause === 'groupBy') outline.grouping.push(...splitOutside(body, isComma).map(render));
    if (clause === 'orderBy') outline.ordering.push(...splitOutside(body, isComma).map(render));
    if (clause === 'limit') outline.limit = limitOf(body) ?? outline.limit;
  }
  return outline;
}

function startsLikeQuery(tokens: Token[]): boolean {
  const first = tokens[0];
  if (first?.kind !== 'word') return false;
  const word = first.text.toLowerCase();
  return word === 'select' || word === 'with';
}

// Tokenizing

function tokenize(sql: string): Token[] {
  const tokens: Token[] = [];
  let depth = 0;
  let spaceBefore = false;
  let index = 0;
  while (index < sql.length) {
    if (/\s/.test(sql[index])) {
      spaceBefore = true;
      index += 1;
    } else if (sql.startsWith('--', index) || sql.startsWith('/*', index)) {
      spaceBefore = true;
      index = endOfComment(sql, index);
    } else {
      const { kind, end } = readToken(sql, index);
      if (kind === 'close') depth = Math.max(0, depth - 1);
      tokens.push({ kind, text: sql.slice(index, end), depth, spaceBefore });
      if (kind === 'open') depth += 1;
      spaceBefore = false;
      index = end;
    }
  }
  return tokens;
}

function atComment(sql: string, index: number): boolean {
  return sql.startsWith('--', index) || sql.startsWith('/*', index);
}

/** The index after the comment starting at `start`; an unterminated comment runs to the end. */
function endOfComment(sql: string, start: number): number {
  const closer = sql.startsWith('--', start) ? '\n' : '*/';
  const found = sql.indexOf(closer, start + 2);
  if (found === -1) return sql.length;
  return found + closer.length;
}

/** The index after the quoted text starting at `start`, where a doubled quote is an escaped quote. */
function endOfQuoted(sql: string, start: number): number {
  const quote = sql[start];
  let index = start + 1;
  while (index < sql.length) {
    if (sql[index] !== quote) index += 1;
    else if (sql[index + 1] === quote) index += 2;
    else return index + 1;
  }
  return sql.length;
}

function endOfRun(sql: string, start: number, belongs: RegExp): number {
  let index = start;
  while (index < sql.length && belongs.test(sql[index]) && !atComment(sql, index)) index += 1;
  return index;
}

function readToken(sql: string, start: number): { kind: TokenKind; end: number } {
  const character = sql[start];
  if (character === "'") return { kind: 'string', end: endOfQuoted(sql, start) };
  if (character === '"') return { kind: 'quoted', end: endOfQuoted(sql, start) };
  if (character === '(') return { kind: 'open', end: start + 1 };
  if (character === ')') return { kind: 'close', end: start + 1 };
  if (character === ',') return { kind: 'comma', end: start + 1 };
  if (WORD_CHARACTER.test(character))
    return { kind: 'word', end: endOfRun(sql, start, WORD_CHARACTER) };
  return { kind: 'operator', end: endOfRun(sql, start, OPERATOR_CHARACTER) };
}

// Sources

/** Every dataset named right after FROM or JOIN, at any depth, once each in first-seen order. */
function sourcesOf(tokens: Token[]): string[] {
  const sources = new Set<string>();
  tokens.forEach((token, index) => {
    if (!isWord(token, 'from') && !isWord(token, 'join')) return;
    const next = tokens[index + 1];
    const ref = next && datasetRefOf(next);
    if (ref) sources.add(ref);
  });
  return [...sources];
}

function datasetRefOf(token: Token): string | null {
  if (token.kind === 'word') return DATASET_REF.test(token.text) ? token.text : null;
  if (token.kind !== 'quoted') return null;
  const name = token.text.slice(1, -1);
  return DATASET_REF.test(name) ? name : null;
}

// Clauses

function isWord(token: Token, word: string): boolean {
  return token.kind === 'word' && token.text.toLowerCase() === word;
}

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

function limitOf(body: Token[]): number | undefined {
  if (body.length !== 1 || !/^\d+$/.test(body[0].text)) return undefined;
  return Number(body[0].text);
}

// Splitting and rendering

function isComma(token: Token): boolean {
  return token.depth === 0 && token.kind === 'comma';
}

/** A separator test for depth-0 AND that skips the AND belonging to a BETWEEN. */
function andSeparator(): (token: Token) => boolean {
  let betweenOpen = false;
  return (token) => {
    if (token.depth !== 0) return false;
    if (isWord(token, 'between')) betweenOpen = true;
    if (!isWord(token, 'and')) return false;
    if (!betweenOpen) return true;
    betweenOpen = false;
    return false;
  };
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
function render(tokens: Token[]): string {
  return tokens
    .map((token, index) => (index > 0 && token.spaceBefore ? ` ${token.text}` : token.text))
    .join('');
}
