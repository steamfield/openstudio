/**
 * How heavy a map is to draw on the server, and the limits past which its picture is left out of
 * a write or refused by `render_chart`. Drawing is synchronous on the server's event loop, so a
 * map of thousands of detailed shapes holds up every other request while it draws. Pure.
 */
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { groupedCount } from '@openstudio/core/geography/wording';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';

/** A map's shapes and the size of its boundaries as JSON text. */
export interface MapWeight {
  shapes: number;
  bytes: number;
}

/** A write draws its picture only below both: US counties (3,231 shapes) stays under them. */
export const WRITE_PICTURE_LIMIT: MapWeight = { shapes: 4_000, bytes: 4_000_000 };

/**
 * `render_chart` draws a map only within both: the largest file the editor accepts as an upload.
 * A map past them comes only from a chart file edited by hand.
 */
export const RENDER_LIMIT: MapWeight = { shapes: 10_000, bytes: 10_000_000 };

/** The weight of `project`'s map with its boundaries attached; undefined for a chart or table. */
export function mapWeight(project: StudioProject): MapWeight | undefined {
  const map = mapOf(project.spec);
  if (!map) return undefined;
  const shapes = featureIndex(map.geo).features.length;
  const bytes = JSON.stringify(map.geo.features ?? null).length;
  return { shapes, bytes };
}

function exceeds(weight: MapWeight, limit: MapWeight): boolean {
  return weight.shapes > limit.shapes || weight.bytes > limit.bytes;
}

/** Megabytes as a sentence writes them: "9.7 MB", "4 MB". */
function megabytes(bytes: number): string {
  const value = Math.round(bytes / 100_000) / 10;
  return `${value} MB`;
}

function described({ shapes, bytes }: MapWeight): string {
  return `${groupedCount(shapes)} shapes from ${megabytes(bytes)} of boundaries`;
}

function limitText({ shapes, bytes }: MapWeight): string {
  return `${groupedCount(shapes)} shapes or ${megabytes(bytes)}`;
}

/** Why a write leaves out the picture of `project`, or undefined when it draws one. */
export function pictureLeftOut(project: StudioProject): string | undefined {
  const weight = mapWeight(project);
  if (!weight || !exceeds(weight, WRITE_PICTURE_LIMIT)) return undefined;
  return `The picture was left out: this map draws ${described(weight)}, more than a write draws (${limitText(WRITE_PICTURE_LIMIT)}). Call render_chart to draw it.`;
}

/** Why `render_chart` refuses to draw `project`, or undefined when it draws it. */
export function renderRefusal(project: StudioProject): string | undefined {
  const weight = mapWeight(project);
  if (!weight || !exceeds(weight, RENDER_LIMIT)) return undefined;
  return `This map draws ${described(weight)}, more than the server draws (${limitText(RENDER_LIMIT)}). Export its image from the editor instead.`;
}
