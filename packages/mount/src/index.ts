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
  MarkEvent,
  ReaderSelection,
  ResolvedChrome,
  ResolvedTheme,
  SequenceSpec,
} from '@opendata-ai/openchart-core';
import type {
  ChartSequenceController,
  SequenceSnapshot,
} from '@opendata-ai/openchart-vanilla/sequence';

export type { ChartSequenceController, SequenceSnapshot };

import type { ExportFont } from '@opendata-ai/openchart-vanilla';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { watchDraws } from './draws';
import { exportVisualization } from './export';
import { loadRenderer } from './load';
import type { CreateRenderer, Renderer } from './renderer';

/** How a mounted visualization behaves and whom it tells about draws, edits and selection. */
export interface MountOptions {
  /** A companion for this read-only mount. A new document gets a fresh mount. */
  sequence?: SequenceSpec;
  /** The initial dark mode; change it with setDarkMode. */
  darkMode: DarkMode;
  /** Charts: read, select or edit. Tables: 'select' is column select. Maps: read only. */
  interaction: 'read' | 'select' | 'edit';
  /** Starts OpenChart's reader in read mode. The editor passes true, the embed false. */
  reader: boolean;
  /** Color for the selected part, since this module reads no editor CSS. */
  selectionColor?: string;
  /** Outline only the clicked bar, column or stacked segment in select and edit modes. */
  selectBarMarks?: boolean;
  /** A chart part or table column drawn as selected at mount. */
  selectedElement?: ElementRef | null;
  /** Receives chart edit transactions in edit mode. */
  onEdit?: (transaction: EditTransaction) => void;
  /** Receives a selected chart part, or a pressed table column. */
  onSelect?: (element: ElementRef) => void;
  /** Receives a deselection. */
  onDeselect?: (element: ElementRef | null) => void;
  /**
   * Charts only: receives the data row of a clicked mark, after the selection the click made.
   * Omitted, the chart listens for no mark clicks; only the editor's preview asks for them.
   */
  onMarkClick?: (event: MarkEvent) => void;
  /** Receives placement-tool changes, including completion and cancellation. */
  onPlacementToolChange?: (tool: AnnotationPlacementTool | null) => void;
  /** Called after each draw, resize and replay. */
  onDrawn?: (drawn: { layout: ChartLayout | null; width: number; height: number }) => void;
  /** Receives reader output, and table row and map mark clicks as pins. */
  onInspect?: (selection: ReaderSelection) => void;
  /** Receives the engine's message on a failed draw, and null after a good one. */
  onError?: (message: string | null) => void;
}

/**
 * A request to export the drawn visualization. A PNG may take any positive finite scale, so an
 * exact frame can be rasterized at a fractional density; the other formats keep 1, 2 or 3.
 */
export type ExportRequest =
  | { format: 'svg' | 'jpg' | 'webp'; scale: 1 | 2 | 3; fonts?: ExportFont[] }
  | { format: 'png'; scale: number; fonts?: ExportFont[] };

/** The chrome and background the engine resolved for a drawn chart or map. */
export interface DrawnChrome {
  /** Only the chrome elements the engine kept, with their text and positions. */
  chrome: ResolvedChrome;
  /** The resolved theme background, adapted for the current dark mode. */
  background: string;
}

/** A visualization drawn into a container. */
export interface MountedVisualization {
  readonly kind: 'chart' | 'table' | 'map';
  /** Colors for reader controls outside the renderer, or null before a draw. */
  readonly colors: ResolvedTheme['colors'] | null;
  /** The drawn chart's layout for the design review; null for tables, maps and before a draw. */
  readonly layout: ChartLayout | null;
  readonly sequence?: ChartSequenceController | null;
  /**
   * Redraws with a new spec without remounting or replaying. On failure destroys the renderer and
   * reports through onError; the next good spec mounts fresh. @throws Never.
   */
  update(spec: SupportedSpec, options?: { selectedElement?: ElementRef | null }): void;
  /** Changes the color scheme in place. The mode survives update, recovery after a failed update, and replay. @throws Never. */
  setDarkMode(mode: DarkMode): void;
  /** Switches interaction in place, starting or stopping the reader. @throws Never. */
  setInteraction(mode: MountOptions['interaction']): void;
  /** Selects or deselects a part; charts focus by default, tables and maps ignore focus. A no-op when nothing is drawn. @throws Never. */
  select(element: ElementRef | null, options?: { focus?: boolean }): void;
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
  /** The drawn chart's or map's resolved chrome and background; null for tables and before a draw. @throws Never. */
  chrome(): DrawnChrome | null;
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
  container: HTMLElement,
  spec: SupportedSpec,
  options: MountOptions,
): MountedVisualization {
  let current = spec;
  let interaction = options.interaction;
  let darkMode = options.darkMode;
  let selectedElement = options.selectedElement;
  let renderer: Renderer | null = null;
  let create: CreateRenderer | null = null;
  let destroyed = false;
  let firstMount = true;
  let pendingTool: AnnotationPlacementTool | null = null;
  const kind = 'type' in spec ? spec.type : 'chart';
  const warned = new Set<string>();
  const size = () => {
    if (!renderer) return { width: 0, height: 0 };
    const figure = kind === 'table' ? container.firstElementChild : container.querySelector('svg');
    const bounds = (figure ?? container).getBoundingClientRect();
    return { width: bounds.width, height: bounds.height };
  };
  const signals = watchDraws(container, {
    ...options,
    read: () => (renderer ? { layout: renderer.layout, ...size() } : null),
    remeasure: kind === 'table' ? undefined : () => attempt(remeasure),
  });
  const { drawn, failed } = signals;
  const attempt = (action: () => void) => {
    if (destroyed) return;
    try {
      action();
    } catch (reason) {
      failed(reason);
    }
  };
  const run = (call: (renderer: Renderer) => void) => {
    if (!renderer) return;
    try {
      call(renderer);
    } catch (reason) {
      const broken = renderer;
      renderer = null;
      broken.destroy();
      throw reason;
    }
    signals.clearError();
    if (kind === 'table') drawn();
  };
  const redraw = (updateOptions?: { selectedElement?: ElementRef | null }) => {
    run((renderer) => renderer.update(structuredClone(current), updateOptions));
  };
  // A spec update replaces OpenChart's sequence controller. Layout changes must
  // keep its playhead and all subscribers, including after a delayed font load.
  const remeasure = () => {
    if (options.sequence && renderer?.drawn.kind === 'chart') renderer.drawn.instance.resize();
    else redraw();
  };
  const mount = () => {
    if (!create || destroyed) return;
    options.onInspect?.({ preview: null, pinned: [], announcement: '' });
    const mountingFirst = firstMount;
    firstMount = false;
    renderer = create(container, structuredClone(current), {
      ...options,
      interaction,
      darkMode,
      selectedElement,
      drawn,
      failed,
    });
    // A placement cancellation can fail before the first chunk loads. Its interaction error
    // must remain visible when that initial draw finishes; a later mount clears it.
    if (!mountingFirst || !signals.error) signals.clearError();
    if (pendingTool) renderer.setPlacementTool?.(pendingTool);
    pendingTool = null;
    if (kind === 'table') drawn();
  };
  const loaded = loadRenderer(kind === 'chart' && options.sequence ? 'sequence' : kind);
  if (typeof loaded === 'function') {
    create = loaded;
    attempt(mount);
  } else {
    void loaded.then((factory) => {
      create = factory;
      attempt(mount);
    }, failed);
  }
  const visualization: MountedVisualization = {
    kind,
    get colors() {
      const drawn = renderer?.drawn;
      return drawn?.kind === 'table' ? drawn.colors : (drawn?.instance.layout.theme.colors ?? null);
    },
    get sequence() {
      const drawn = renderer?.drawn;
      return drawn?.kind === 'chart' ? drawn.instance.sequence : null;
    },
    get layout() {
      return renderer?.layout ?? null;
    },
    update(spec, updateOptions) {
      attempt(() => {
        if (options.sequence && spec === current && !updateOptions && renderer) {
          remeasure();
          return;
        }
        current = spec;
        if (updateOptions && 'selectedElement' in updateOptions)
          selectedElement = updateOptions.selectedElement;
        if (!renderer) {
          mount();
          return;
        }
        redraw(updateOptions);
        if (kind !== 'chart')
          options.onInspect?.({
            preview: null,
            pinned: [],
            announcement:
              'The visualization changed. Select an observation to inspect its current values.',
          });
      });
    },
    setDarkMode(mode) {
      attempt(() => {
        if (mode === darkMode) return;
        darkMode = mode;
        // Undo can change only the mode after a failed draw destroyed the renderer.
        if (!renderer) mount();
        else run((renderer) => renderer.setDarkMode(mode));
      });
    },
    setInteraction(mode) {
      attempt(() => {
        const leavingEdit = interaction === 'edit' && mode !== 'edit';
        interaction = mode;
        if (renderer) renderer.setInteraction?.(mode);
        else if (leavingEdit && pendingTool) {
          pendingTool = null;
          options.onPlacementToolChange?.(null);
        }
        if (kind === 'table') drawn();
      });
    },
    select(element, selectOptions) {
      attempt(() => {
        if (!renderer) return;
        selectedElement = element;
        renderer.select?.(element, selectOptions);
        if (kind === 'table') drawn();
      });
    },
    setPlacementTool(tool) {
      attempt(() => {
        if (renderer) renderer.setPlacementTool?.(tool);
        else if (firstMount && interaction === 'edit') pendingTool = tool;
      });
    },
    replay() {
      attempt(() => {
        if (!renderer) return;
        if (renderer.replay) renderer.replay();
        else {
          renderer.destroy();
          renderer = null;
          mount();
        }
      });
    },
    clearReader() {
      attempt(() => {
        renderer?.clearReader?.();
        options.onInspect?.({ preview: null, pinned: [], announcement: 'Selection dismissed.' });
      });
    },
    whenDrawn() {
      return signals.wait(remeasure);
    },
    size,
    chrome() {
      const drawn = renderer?.drawn;
      if (!drawn || drawn.kind === 'table') return null;
      const { chrome, theme } = drawn.instance.layout;
      return { chrome, background: theme.colors.background };
    },
    async export(request) {
      if (!renderer || signals.error)
        throw new Error(signals.error || 'The visualization has not rendered yet.');
      return exportVisualization(renderer.drawn, request, warned);
    },
    destroy() {
      attempt(() => {
        const mounted = renderer;
        renderer = null;
        destroyed = true;
        signals.stop();
        mounted?.destroy();
      });
    },
  };
  return visualization;
}
