/**
 * Tokenizes SQL for source facts and the query outline. Each token records its parenthesis
 * depth. Quoted names, strings and comments cannot introduce keywords.
 */

/** What a token is: a word or number, a string literal, a quoted name, punctuation or an operator. */
export type TokenKind =
  'word' | 'string' | 'quoted' | 'open' | 'close' | 'comma' | 'semicolon' | 'operator';

/** One piece of the SQL as written. */
export interface Token {
  kind: TokenKind;
  text: string;
  /** Parenthesis depth: 0 for the outermost query. An opening or closing parenthesis has the depth outside it. */
  depth: number;
  /** Whether whitespace or a comment came before this token in the SQL. */
  spaceBefore: boolean;
}

const WORD_CHARACTER = /[\w$./:-]/;
const OPERATOR_CHARACTER = /[^\s\w$./:'"(),;?-]/;

const PUNCTUATION: Record<string, TokenKind> = {
  '(': 'open',
  ')': 'close',
  ',': 'comma',
  ';': 'semicolon',
};

/** Whether `token` is the word `word`, in any letter case. */
export function isWord(token: Token, word: string): boolean {
  return token.kind === 'word' && token.text.toLowerCase() === word;
}

/** The tokens of the first statement in `sql`: everything before its first depth-0 semicolon. */
export function tokenizeFirstStatement(sql: string): Token[] {
  const tokens = tokenize(sql);
  const end = tokens.findIndex((token) => token.kind === 'semicolon' && token.depth === 0);
  return end === -1 ? tokens : tokens.slice(0, end);
}

/** All statements, including semicolons, so a fact cannot ignore a second query. */
export function tokenize(sql: string): Token[] {
  const tokens: Token[] = [];
  let depth = 0;
  let spaceBefore = false;
  let index = 0;
  while (index < sql.length) {
    if (/\s/.test(sql[index])) {
      spaceBefore = true;
      index += 1;
    } else if (atComment(sql, index)) {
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
  if (sql.startsWith('--', start)) {
    let end = start + 2;
    while (end < sql.length && sql[end] !== '\n' && sql[end] !== '\r') end++;
    return end;
  }
  let depth = 1;
  let index = start + 2;
  while (index < sql.length && depth) {
    if (sql.startsWith('/*', index)) {
      depth++;
      index += 2;
    } else if (sql.startsWith('*/', index)) {
      depth--;
      index += 2;
    } else index++;
  }
  return index;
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
  if (character === '?') return { kind: 'operator', end: start + 1 };
  const punctuation = PUNCTUATION[character];
  if (punctuation) return { kind: punctuation, end: start + 1 };
  if (WORD_CHARACTER.test(character))
    return { kind: 'word', end: endOfRun(sql, start, WORD_CHARACTER) };
  return { kind: 'operator', end: endOfRun(sql, start, OPERATOR_CHARACTER) };
}
