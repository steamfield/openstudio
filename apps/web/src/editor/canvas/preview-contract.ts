/** Public contracts for imperative preview rendering. */
import type {
  AnnotationPlacementTool,
  ChartLayout,
  DataRow,
  DesignDiagnostic,
  EditTransaction,
  ElementRef,
  ReaderSelection,
} from '@opendata-ai/openchart-core';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import type { DarkModeSetting } from '@openstudio/core/theme/types';
import type { TableColumnSelection } from '../state/state';

/** Controls for the rendered preview. @throws Never. */
export interface PreviewHandle {
  /** The current draw, including preview-only filtering. */
  readonly layout: ChartLayout | null;
  /** Clears the reader's pinned observations. */
  clearSelection(): void;
  /** Selects an element in select or edit mode, preserving focus. @throws Never. */
  select(element: ElementRef | null): void;
  /** Returns focus to the chart after a pointer selection has no Inspector input. */
  focus(): void;
  /** No-op unless the chart is in edit mode. @throws Never. */
  setPlacementTool(tool: AnnotationPlacementTool | null): void;
}
/** Chart callbacks and rendered preview options. @throws Never. */
export interface PreviewProps {
  /**
   * Receives a part selected on a chart in select or edit mode. `redrawn` is true when the preview
   * is drawing `selectedElement` again, which is no new choice by the author.
   */
  onSelect?: (element: ElementRef, pointer?: boolean, redrawn?: boolean) => void;
  /** Receives a part deselected on a chart in select or edit mode. */
  onDeselect?: (element: ElementRef) => void;
  /**
   * Opts a chart into mark clicks in select and edit mode: receives a clicked mark's data row after
   * the selection the click made, and null when that selection ends.
   */
  onMarkSelect?: (datum: DataRow | null) => void;
  /** Called after a chart, map or table has drawn. */
  onReady?: () => void;
  /** Receives the chart layout after each successful draw, including resize and replay. */
  onDrawn?: (layout: ChartLayout) => void;
  /** The controlled chart part; null clears the previously controlled selection. */
  selectedElement?: ElementRef | null;
  /** The chart, map or table to render, including any preview-only filtering. */
  spec: SupportedSpec;
  /** Color scheme used by the visualization. */
  darkMode: DarkModeSetting;
  /** Canonical document for reviewing a filtered preview. */
  editSource?: SupportedSpec;
  /** Increment to replay a chart in place or remount a table or map for its entrance. */
  replay: number;
  /** Chart interaction mode; defaults to read with an observation reader. */
  interaction?: 'read' | 'select' | 'edit';
  /** Receives chart placement-tool changes, including completion and cancellation. */
  onPlacementToolChange?: (tool: AnnotationPlacementTool | null) => void;
  /** Receives diagnostics from reviewing the canonical document against the drawn layout. */
  onReview?: (diagnostics: DesignDiagnostic[]) => void;
  /** Receives chart edit transactions with their target part. */
  onEdit?: (target: ElementRef, transaction: EditTransaction) => void;
  /** Receives observation previews, pins and selection announcements for every renderer. */
  onInspect: (state: ReaderSelection) => void;
  /**
   * Receives the engine's message whenever the chart cannot be drawn, and null
   * after each successful draw. When given, the preview shows no alert itself.
   */
  onError?: (message: string | null) => void;
  /** Mounts a table in select mode, where each header label is a button that selects its column. */
  selectColumns?: boolean;
  /** The table column drawn as selected; null or omitted selects none. */
  selectedColumn?: TableColumnSelection | null;
  /** Receives the column a header press selects, or null when the reader clears it with Escape. */
  onColumnSelect?: (selection: TableColumnSelection | null, pointer?: boolean) => void;
  /**
   * The bundled set the project waits for while its map's boundaries are not attached
   * (`needsGeography`). The preview shows a notice naming it, with Try again, in the map's place.
   */
  waitingFor?: BundledGeographyId;
}
