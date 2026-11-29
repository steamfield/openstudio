/**
 * Delimited text (CSV, TSV or semicolon CSV) to rows of cell text: refuses binary input, sniffs
 * the delimiter, checks quotes strictly, then parses with d3-dsv.
 */

import { dsvFormat } from 'd3-dsv';
import { ImportRefusedError, ProjectFormatError } from '../errors';

/** How far into the text a NUL byte marks it as binary. */
const BINARY_PROBE_LENGTH = 1024;
const BYTE_ORDER_MARK = /^﻿/;

type Delimiter = ',' | ';' | '\t';

/**
 * The rows of `text`, header first, with the delimiter sniffed from the first line: tab when it
 * has an unquoted tab, else semicolon when it has more unquoted semicolons than commas, else
 * comma. A leading BOM is dropped, and `\r\n`, `\n` and `\r` all end a row.
 * @throws {ImportRefusedError} When the text is binary: "This is not text. Choose a CSV, TSV or XLSX file."
 * @throws {ProjectFormatError} When a quote is unclosed or misplaced: "Check quoted values: …".
 */
export function delimitedCells(text: string): string[][] {
  if (text.slice(0, BINARY_PROBE_LENGTH).includes('\u0000'))
    throw new ImportRefusedError('This is not text. Choose a CSV, TSV or XLSX file.');
  const source = text.replace(BYTE_ORDER_MARK, '');
  const delimiter = sniffDelimiter(source);
  checkQuotes(source, delimiter);
  return dsvFormat(delimiter).parseRows(source);
}

/** The delimiter the first line uses, counting only characters outside quotes. */
function sniffDelimiter(text: string): Delimiter {
  let quoted = false;
  let semicolons = 0;
  let commas = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') index++;
      else quoted = !quoted;
      continue;
    }
    if (quoted) continue;
    if (char === '\t') return '\t';
    if (char === '\n' || char === '\r') break;
    if (char === ';') semicolons++;
    if (char === ',') commas++;
  }
  return semicolons > commas ? ';' : ',';
}

/**
 * Refuses quotes d3-dsv would accept loosely and silently lose data over: an unclosed quote, a
 * quote inside an unquoted value, or text after a closing quote.
 * @throws {ProjectFormatError} When any quote is misplaced.
 */
function checkQuotes(text: string, delimiter: Delimiter): void {
  let quoted = false;
  let fieldStart = true;
  let closedQuote = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char !== '"') continue;
      if (text[index + 1] === '"') index++;
      else {
        quoted = false;
        closedQuote = true;
      }
    } else if (char === delimiter || char === '\n' || char === '\r') {
      fieldStart = true;
      closedQuote = false;
    } else if (char === '"' && fieldStart) {
      quoted = true;
      fieldStart = false;
    } else {
      if (char === '"' || closedQuote) throw quoteError();
      fieldStart = false;
    }
  }
  if (quoted) throw quoteError();
}

function quoteError(): ProjectFormatError {
  return new ProjectFormatError(
    'Check quoted values: close every quote, escape quotes as "", and separate columns with delimiters.',
  );
}
