/** Builds cross-origin sandbox links without changing the author's query formatting. */
import type { QueryParam } from '@openstudio/core/assistant/find-data';
import { isWord, tokenizeFirstStatement } from '@openstudio/core/opendata/sql-tokens';
import { OPENDATA_SITE } from './client';

/** Tokens with original offsets, skipping trivia so comments cannot supply a false match. */
function positionedTokens(sql: string) {
  let position = 0;
  return tokenizeFirstStatement(sql).map((token) => {
    const trivia =
      sql.slice(position).match(/^(?:\s+|--[^\n]*(?:\n|$)|\/\*[\s\S]*?(?:\*\/|$))*/)?.[0] ?? '';
    position += trivia.length;
    const start = position;
    position += token.text.length;
    return { ...token, start, end: position };
  });
}

/** Substitutes first-statement placeholders in order, leaving literals and comments intact. */
export function inlineQueryParams(sql: string, params?: readonly QueryParam[]): string {
  let index = 0;
  let copied = 0;
  let result = '';
  for (const token of positionedTokens(sql)) {
    if (token.kind !== 'operator' || token.text !== '?') continue;
    const value = params?.[index++];
    if (value === undefined) continue;
    const literal =
      value === null
        ? 'NULL'
        : typeof value === 'string'
          ? `'${value.replaceAll("'", "''")}'`
          : typeof value === 'boolean'
            ? value
              ? 'TRUE'
              : 'FALSE'
            : value < 0
              ? `(${value})`
              : String(value);
    result += sql.slice(copied, token.start) + literal;
    copied = token.end;
  }
  return result + sql.slice(copied);
}

/** Stages SQL in OpenData, quoting clause-level dataset refs without running it. */
export function sandboxUrl(sql: string, params?: readonly QueryParam[]): string {
  const bound = inlineQueryParams(sql, params);
  const tokens = positionedTokens(bound);
  const selectDepths = new Set<number>();
  let copied = 0;
  let normalized = '';
  let dataset: string | undefined;

  for (const [index, token] of tokens.entries()) {
    if (token.kind === 'close') {
      for (const depth of selectDepths) {
        if (depth > token.depth) selectDepths.delete(depth);
      }
    }
    if (isWord(token, 'select')) selectDepths.add(token.depth);
    const previous = tokens[index - 1];
    if (
      !selectDepths.has(token.depth) ||
      !previous ||
      previous.depth !== token.depth ||
      (!isWord(previous, 'from') && !isWord(previous, 'join'))
    )
      continue;
    if (token.kind !== 'word' && token.kind !== 'quoted') continue;
    const text = token.kind === 'quoted' ? token.text.slice(1, -1) : token.text;
    const ref = text.match(/^([a-z\d][\w-]*)[/.]([a-z\d][\w.:-]*)$/i);
    if (!ref || (token.kind === 'quoted' && !token.text.endsWith('"'))) continue;
    const canonical = `${ref[1]}/${ref[2]}`;
    dataset ??= canonical;
    if (token.kind === 'word') {
      normalized += `${bound.slice(copied, token.start)}"${canonical}"`;
      copied = token.end;
    }
  }
  normalized += bound.slice(copied);
  const url = new URL('/sandbox', OPENDATA_SITE);
  if (dataset) url.searchParams.set('dataset', dataset);
  url.searchParams.set('sql', normalized);
  return url.href;
}
