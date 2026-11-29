/** Delimited text (CSV, TSV or semicolon CSV) to rows of cell text. */

/**
 * The rows of `text`, header first, with the delimiter sniffed from the first line: tab when it
 * has an unquoted tab, else semicolon when it has more unquoted semicolons than commas, else
 * comma. A leading BOM is dropped, and `\r\n`, `\n` and `\r` all end a row.
 * @throws {ImportRefusedError} When the text is binary: "This is not text. Choose a CSV, TSV or XLSX file."
 * @throws {ProjectFormatError} When a quote is unclosed or misplaced: "Check quoted values: …".
 */
export function delimitedCells(_text: string): string[][] {
  throw new Error('not implemented: delimitedCells');
}
