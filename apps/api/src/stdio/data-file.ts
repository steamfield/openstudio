/** Reads a local table and substitutes the matching HTTP tool argument. */
import { extname, isAbsolute } from 'node:path';
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { delimitedCells } from '@openstudio/core/import/delimited';
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS } from '@openstudio/core/import/limits';
import { isPlainObject, isPlainObjectList } from '@openstudio/core/project-format/fields';
import { columnarProblem } from '../mcp/columnar';
import { cellProblem } from '../mcp/rows-csv';
import type { FileAccess } from './command';
import { acceptsFile } from './tools';

function checkRows(path: string, count: number) {
  if (!count) throw new ImportRefusedError(`No data rows in ${path}. Supply a nonempty table.`);
  if (count > MAX_IMPORT_ROWS)
    throw new ImportRefusedError(`More than 20,000 rows in ${path}. Supply fewer rows.`);
}

function jsonTable(path: string, text: string, modified: Date) {
  const shape = `Use an OpenData result or a JSON array of row objects in ${path}.`;
  let saved: unknown;
  try {
    saved = JSON.parse(text);
  } catch (cause) {
    if (!(cause instanceof SyntaxError)) throw cause;
    throw new ImportRefusedError(shape, { cause });
  }
  if (isPlainObjectList(saved)) {
    checkRows(path, saved.length);
    if (cellProblem(saved)) throw new ImportRefusedError(shape);
    return { rows: saved };
  }
  if (!isPlainObject(saved)) throw new ImportRefusedError(shape);
  return savedQuery(path, saved, modified);
}

/**
 * Separates the query from a bare response or a saved wrapper with a response under body.
 * @throws ImportRefusedError when the query failed or its rows cannot be charted.
 */
function savedQuery(path: string, saved: Record<string, unknown>, modified: Date) {
  if (saved.ok === false)
    throw new ImportRefusedError(`That query failed, so there is nothing to chart: ${path}`);
  const { sql, params, sql_params, retrievedAt, ...response } = saved;
  const columnar = 'body' in saved ? saved.body : response;
  if (isPlainObject(columnar) && Array.isArray(columnar.rows))
    checkRows(path, columnar.rows.length);
  const problem = columnarProblem(columnar);
  if (problem) throw new ImportRefusedError(`${path}: ${problem}`);
  if (typeof sql !== 'string') return { columnar };
  return {
    columnar,
    origin: {
      sql,
      params: params ?? sql_params ?? undefined,
      retrievedAt: retrievedAt ?? modified.toISOString(),
    },
  };
}

function tableSource(path: string, text: string, modified: Date) {
  if (!text.trim()) throw new ImportRefusedError(`The file is empty: ${path}`);
  if (!['.csv', '.tsv'].includes(extname(path).toLowerCase()))
    return jsonTable(path, text, modified);
  let cells: string[][];
  try {
    cells = delimitedCells(text);
  } catch (cause) {
    if (cause instanceof ProjectFormatError || cause instanceof ImportRefusedError)
      throw new ImportRefusedError(`Check the CSV or TSV file ${path}. ${cause.message}`, {
        cause,
      });
    throw cause;
  }
  checkRows(path, cells.filter((row, index) => index > 0 && row.some(Boolean)).length);
  return { csv: text };
}

async function readTable(path: string, files: FileAccess) {
  try {
    const info = await files.stat(path);
    if (!info.isFile()) throw new ImportRefusedError(`Choose a regular file: ${path}`);
    if (info.size > MAX_IMPORT_BYTES)
      throw new ImportRefusedError(`The file exceeds 5 MB: ${path}`);
    const text = (await files.readFile(path, 'utf8')).replace(/^\uFEFF/, '');
    return { text, modified: info.mtime };
  } catch (cause) {
    if (cause instanceof ImportRefusedError) throw cause;
    throw new ImportRefusedError(`Cannot read ${path}. Check the path and permissions.`, { cause });
  }
}

/**
 * Expands dataFile before the request size check or any contact with the server.
 * @throws ImportRefusedError for a conflicting source, unreadable file or invalid table.
 */
export async function fileArguments(
  name: string,
  args: Record<string, unknown>,
  files: FileAccess,
) {
  if (!acceptsFile(name) || !('dataFile' in args)) return args;
  const { dataFile: path, ...rest } = args;
  if (typeof path !== 'string')
    throw new ImportRefusedError('Supply dataFile as an absolute path.');
  if (!isAbsolute(path)) throw new ImportRefusedError(`Use an absolute path for dataFile: ${path}`);
  if (['csv', 'rows', 'columnar', 'spec'].some((key) => key in rest))
    throw new ImportRefusedError(`Supply only one data source with dataFile: ${path}`);
  const { text, modified } = await readTable(path, files);
  return { ...tableSource(path, text, modified), ...rest };
}
