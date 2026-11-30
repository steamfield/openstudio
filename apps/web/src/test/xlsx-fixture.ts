/**
 * Builds small Excel workbooks (.xlsx) in memory for tests, so no binary fixtures are checked in
 * and nothing is downloaded. Each workbook is the minimum Excel and `read-excel-file` accept,
 * zipped with fflate's `zipSync`: text goes to the shared strings, numbers and booleans are
 * typed cells, and dates are serial numbers with Excel's built-in date format (`m/d/yyyy`).
 */

import { strToU8, zipSync } from 'fflate';

/** One cell as a test writes it; null leaves the cell out. */
export type FixtureCell = string | number | boolean | Date | null;

/** A sheet as a test writes it: its name and its rows, the first usually the headings. */
export interface FixtureSheet {
  name: string;
  rows: readonly (readonly FixtureCell[])[];
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CONTENT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const DAY_MS = 86_400_000;
/** Days from Excel's day zero (1899-12-30, after its 1900 leap-year bug) to 1970-01-01. */
const EPOCH_DAYS = 25_569;
/** The cell style index that applies built-in number format 14, a date. */
const DATE_STYLE = 1;

/** `text` with the five XML special characters escaped. */
function escaped(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char] ?? char,
  );
}

/** The column letters for a 0-based index: A, B, …, Z, AA. */
function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/** Collects each distinct text once and gives its index in the shared strings part. */
class SharedStrings {
  readonly texts: string[] = [];
  private readonly indexes = new Map<string, number>();

  indexOf(text: string): number {
    let index = this.indexes.get(text);
    if (index === undefined) {
      index = this.texts.length;
      this.texts.push(text);
      this.indexes.set(text, index);
    }
    return index;
  }

  xml(): string {
    const items = this.texts.map((text) => `<si><t xml:space="preserve">${escaped(text)}</t></si>`);
    return `${XML}<sst xmlns="${MAIN}" count="${items.length}" uniqueCount="${items.length}">${items.join('')}</sst>`;
  }
}

/** One `<c>` element, or an empty string for a null cell. */
function cellXml(cell: FixtureCell, ref: string, strings: SharedStrings): string {
  if (cell === null) return '';
  if (typeof cell === 'string') return `<c r="${ref}" t="s"><v>${strings.indexOf(cell)}</v></c>`;
  if (typeof cell === 'boolean') return `<c r="${ref}" t="b"><v>${cell ? 1 : 0}</v></c>`;
  if (cell instanceof Date)
    return `<c r="${ref}" s="${DATE_STYLE}"><v>${cell.getTime() / DAY_MS + EPOCH_DAYS}</v></c>`;
  return `<c r="${ref}"><v>${cell}</v></c>`;
}

/** A worksheet part holding `rows`. */
function sheetXml(rows: FixtureSheet['rows'], strings: SharedStrings): string {
  const body = rows
    .map((row, r) => {
      const cells = row.map((cell, c) => cellXml(cell, `${columnName(c)}${r + 1}`, strings));
      return `<row r="${r + 1}">${cells.join('')}</row>`;
    })
    .join('');
  return `${XML}<worksheet xmlns="${MAIN}"><sheetData>${body}</sheetData></worksheet>`;
}

/** The workbook part, its relationships, and the package parts that point at them. */
function packageParts(sheets: readonly FixtureSheet[]): Record<string, string> {
  const ids = sheets.map((_, i) => i + 1);
  const sheetList = ids
    .map((id) => `<sheet name="${escaped(sheets[id - 1].name)}" sheetId="${id}" r:id="rId${id}"/>`)
    .join('');
  const sheetRels = ids
    .map(
      (id) =>
        `<Relationship Id="rId${id}" Type="${RELS}/worksheet" Target="worksheets/sheet${id}.xml"/>`,
    )
    .join('');
  const n = sheets.length;
  const sheetTypes = ids
    .map(
      (id) =>
        `<Override PartName="/xl/worksheets/sheet${id}.xml" ContentType="${CONTENT}.worksheet+xml"/>`,
    )
    .join('');
  return {
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CONTENT}.sheet.main+xml"/>${sheetTypes}<Override PartName="/xl/styles.xml" ContentType="${CONTENT}.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${CONTENT}.sharedStrings+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${PACKAGE_RELS}"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${XML}<workbook xmlns="${MAIN}" xmlns:r="${RELS}"><sheets>${sheetList}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="${PACKAGE_RELS}">${sheetRels}<Relationship Id="rId${n + 1}" Type="${RELS}/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="${RELS}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/styles.xml': `${XML}<styleSheet xmlns="${MAIN}"><fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  };
}

/**
 * The bytes of an .xlsx workbook with `sheets` in order. A sheet with no rows is an empty sheet.
 * @throws {RangeError} When `sheets` is empty, since a workbook needs at least one sheet.
 */
export function workbookBytes(sheets: readonly FixtureSheet[]): Uint8Array<ArrayBuffer> {
  if (!sheets.length) throw new RangeError('A workbook needs at least one sheet.');
  const strings = new SharedStrings();
  const parts: Record<string, string> = packageParts(sheets);
  sheets.forEach(({ rows }, i) => {
    parts[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(rows, strings);
  });
  parts['xl/sharedStrings.xml'] = strings.xml();
  const files = Object.fromEntries(
    Object.entries(parts).map(([path, xml]) => [path, strToU8(xml)]),
  );
  return new Uint8Array(zipSync(files));
}

/**
 * The workbook as a `File` named `name`, as a drop or a file chooser hands it over.
 * @throws {RangeError} When `sheets` is empty.
 */
export function workbookFile(sheets: readonly FixtureSheet[], name = 'budget.xlsx'): File {
  return new File([workbookBytes(sheets)], name, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
