/** Public contracts for imperative preview rendering. */
import type {
  AnnotationPlacementTool,
  ChartLayout,
  DesignDiagnostic,
  EditTransaction,
  ElementRef,
  ReaderSelection,
} from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '../../core/spec-kind';
import type { TableColumnSelection } from '../state/state';

/** Controls for the rendered preview. @throws Through export when rendering fails. */
export interface PreviewHandle {
  /**
   * Exports the current preview in the requested format.
   * @throws {Error} When the preview cannot render or export the requested format.
   */
  export(format: 'svg' | 'png'): string | Promise<Blob> | Promise<string>;
  /** Clears the reader's pinned observations. */
  clearSelection(): void;
  /** Selects an element in select or edit mode. @throws Never. */
  select(element: ElementRef | null): void;
  /** No-op unless the chart is in edit mode. @throws Never. */
  setPlacementTool(tool: AnnotationPlacementTool | null): void;
}
/** Chart callbacks and rendered preview options. @throws Never. */
export interface PreviewProps {
  onSelect?: (element: ElementRef) => void;
  onDeselect?: (element: ElementRef) => void;
  onDrawn?: (layout: ChartLayout) => void;
  selectedElement?: ElementRef | null;
  spec: SupportedSpec;
  /** Canonical document for reviewing a filtered preview. */
  editSource?: SupportedSpec;
  replay: number;
  interaction?: 'read' | 'select' | 'edit';
  onPlacementToolChange?: (tool: AnnotationPlacementTool | null) => void;
  onReview?: (diagnostics: DesignDiagnostic[]) => void;
  onEdit?: (target: ElementRef, transaction: EditTransaction) => void;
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
  onColumnSelect?: (selection: TableColumnSelection | null) => void;
}
