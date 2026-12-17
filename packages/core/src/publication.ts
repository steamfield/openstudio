/** Reader file metadata calculated from the same projection as embed export. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { type EmbedRefusedError, projectEmbed } from './embed-document';
import type { ProjectFormatError } from './errors';
import { REGION_KEY_FIELD } from './geography/types';
import type { StudioProject } from './project';
import type { ShippedData } from './shipped-data';
import { mapOf } from './spec-kind';

/** The actual row sets in the embed, without the values or internal map joins. */
export interface ReaderTable {
  columns: string[];
  rows: number;
}

function readerTable(rows: DataRow[], map: boolean): ReaderTable {
  const columns = [...new Set(rows.flatMap(Object.keys))];
  return {
    rows: rows.length,
    columns: map ? columns.filter((name) => name !== REGION_KEY_FIELD) : columns,
  };
}

/** Published CSV rows, optional reader download and the projected embed or its refusal. */
export interface Publication {
  shipped: ShippedData;
  embed:
    | {
        spec: StudioProject['spec'];
        sequence?: StudioProject['sequence'];
        table: ReaderTable;
        points?: ReaderTable;
      }
    | EmbedRefusedError
    | ProjectFormatError;
  offer: ReaderTable | 'off' | 'unavailable';
  staying: string[];
}

/**
 * Inspect the same snapshot as export. Keep missing selections separate from an off switch.
 * @throws {ProjectFormatError} When a broken recipe leaves the previous rows on the desk.
 */
export function inspectPublication(project: StudioProject): Publication {
  const { shipped, embed } = projectEmbed(project);
  const csv = shipped.getTheData;
  const offer = csv
    ? { columns: csv.columns, rows: csv.rows.length }
    : project.published?.getTheData === undefined
      ? 'off'
      : 'unavailable';
  const staying = shipped.withheld.filter((name) => !csv?.columns.includes(name));
  if (embed instanceof Error) return { shipped, embed, offer, staying };
  const map = mapOf(embed.spec);
  return {
    shipped,
    offer,
    staying,
    embed: {
      ...embed,
      table: readerTable(embed.spec.data, !!map),
      ...(map?.points ? { points: readerTable(map.points.data, true) } : {}),
    },
  };
}
