/** Builds cross-origin sandbox links without changing the author's query formatting. */
import { isWord, tokenizeFirstStatement } from '@openstudio/core/opendata/sql-tokens';
import { OPENDATA_SITE } from './client';

/** Stages SQL in OpenData, quoting dataset refs in its first statement without running it. */
export function sandboxUrl(sql: string): string {
  const tokens = tokenizeFirstStatement(sql);
  let position = 0;
  let copied = 0;
  let normalized = '';
  let dataset: string | undefined;

  for (const [index, token] of tokens.entries()) {
    // The tokenizer omits trivia and offsets. Skip only that trivia to locate each original
    // token; searching for its text could instead match the same text inside a comment.
    const trivia =
      sql.slice(position).match(/^(?:\s+|--[^\n]*(?:\n|$)|\/\*[\s\S]*?(?:\*\/|$))*/)?.[0] ?? '';
    position += trivia.length;
    const start = position;
    position += token.text.length;
    const previous = tokens[index - 1];
    if (!previous || (!isWord(previous, 'from') && !isWord(previous, 'join'))) continue;
    if (token.kind !== 'word' && token.kind !== 'quoted') continue;
    const text = token.kind === 'quoted' ? token.text.slice(1, -1) : token.text;
    const ref = text.match(/^([a-z\d][\w-]*)[/.]([a-z\d][\w.:-]*)$/i);
    if (!ref || (token.kind === 'quoted' && !token.text.endsWith('"'))) continue;
    const canonical = `${ref[1]}/${ref[2]}`;
    dataset ??= canonical;
    if (token.kind === 'word') {
      normalized += `${sql.slice(copied, start)}"${canonical}"`;
      copied = position;
    }
  }
  normalized += sql.slice(copied);
  const url = new URL('/sandbox', OPENDATA_SITE);
  if (dataset) url.searchParams.set('dataset', dataset);
  url.searchParams.set('sql', normalized);
  return url.href;
}
