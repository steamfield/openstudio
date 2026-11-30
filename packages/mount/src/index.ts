/**
 * Draws a chart, table or map into a container with no React, so the editor canvas, image export
 * and the embed runtime all draw through the same code (RFC 11, "Mount contract").
 */
import type {
  AnnotationPlacementTool,
  ChartLayout,
  DarkMode,
  EditTransaction,
  ElementRef,
  ReaderSelection,
} from '@opendata-ai/openchart-core';
import type { ExportFont } from '@opendata-ai/openchart-vanilla';
import type { SupportedSpec } from '@openstudio/core/spec-kind';

/** How a mounted visualization behaves and whom it tells about draws, edits and selection. */
export interface MountOptions {
  /** Owned here and set by RFC 10; the editor passes 'off' until then. */
  darkMode: DarkMode;
  /** Charts: read, select or edit. Tables: 'select' is column select. Maps: read only. */
  interaction: 'read' | 'select' | 'edit';
  /** Starts OpenChart's reader in read mode. The editor passes true, the embed false. */
  reader: boolean;
  /** Color for the selected part, since this module reads no editor CSS. */
  selectionColor?: string;
  /** A chart part or table column drawn as selected at mount. */
  selectedElement?: ElementRef | null;
  /** Receives chart edit transactions in edit mode. */
  onEdit?: (transaction: EditTransaction) => void;
  /** Receives a selected chart part, or a pressed table column. */
  onSelect?: (element: ElementRef) => void;
  /** Receives a deselection. */
  onDeselect?: (element: ElementRef | null) => void;
  /** Receives placement-tool changes, including completion and cancellation. */
  onPlacementToolChange?: (tool: AnnotationPlacementTool | null) => void;
  /** Called after each draw, resize and replay. */
  onDrawn?: (drawn: { layout: ChartLayout | null; width: number; height: number }) => void;
  /** Receives reader output, and table row and map mark clicks as pins. */
  onInspect?: (selection: ReaderSelection) => void;
  /** Receives the engine's message on a failed draw, and null after a good one. */
  onError?: (message: string | null) => void;
}

/** A request to export the drawn visualization. */
export interface ExportRequest {
  format: 'svg' | 'png' | 'jpg';
  scale: 1 | 2 | 3;
  fonts?: ExportFont[];
}

/** A visualization drawn into a container. */
export interface MountedVisualization {
  readonly kind: 'chart' | 'table' | 'map';
  /** The drawn chart's layout for the design review; null for tables, maps and before a draw. */
  readonly layout: ChartLayout | null;
  /**
   * Redraws with a new spec without remounting or replaying. On failure destroys the renderer and
   * reports through onError; the next good spec mounts fresh. @throws Never.
   */
  update(spec: SupportedSpec, options?: { selectedElement?: ElementRef | null }): void;
  /** Switches interaction in place, starting or stopping the reader. @throws Never. */
  setInteraction(mode: MountOptions['interaction']): void;
  /** Selects or deselects a part; a no-op when nothing is drawn. @throws Never. */
  select(element: ElementRef | null): void;
  /** Arms or clears a chart placement tool. @throws Never. */
  setPlacementTool(tool: AnnotationPlacementTool | null): void;
  /** Charts replay their entrance; tables and maps remount. @throws Never. */
  replay(): void;
  /** Clears the reader's pinned observations. @throws Never. */
  clearReader(): void;
  /** Resolves after document fonts are ready and the next draw completes. */
  whenDrawn(): Promise<void>;
  /** The drawn figure's size in CSS pixels. @throws Never. */
  size(): { width: number; height: number };
  /**
   * Exports the drawn visualization: svg as 'svg-with-fonts', scale as dpi.
   * @throws {Error} When nothing is drawn, or a table is asked for jpg.
   */
  export(request: ExportRequest): Promise<Blob | string>;
  /** Removes the renderer and its listeners. @throws Never. */
  destroy(): void;
}

/**
 * Mounts `spec` into `container`.
 * @throws Never; draw failures reach onError.
 */
export function mountVisualization(
  _container: HTMLElement,
  _spec: SupportedSpec,
  _options: MountOptions,
): MountedVisualization {
  throw new Error('not implemented');
}
