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
import { messageOf } from '@openstudio/core/errors';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { exportVisualization } from './export';
import type { CreateRenderer, Renderer } from './renderer';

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

// Reuse loaded factories so later mounts draw in the caller's turn.
const renderers: Partial<Record<MountedVisualization['kind'], CreateRenderer>> = {};
const loadingRenderers: Partial<
  Record<MountedVisualization['kind'], Promise<{ createRenderer: CreateRenderer }>>
> = {};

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
  let selectedElement = options.selectedElement;
  let renderer: Renderer | null = null;
  let create: CreateRenderer | null = null;
  let destroyed = false;
  let error: string | null = null;
  let firstMount = true;
  let pendingTool: AnnotationPlacementTool | null = null;
  const kind = 'type' in spec ? spec.type : 'chart';
  const warned = new Set<string>();
  const waiting = new Set<{ resolve(): void; reject(reason: Error): void }>();
  const size = () => {
    if (!renderer) return { width: 0, height: 0 };
    const figure = kind === 'table' ? container.firstElementChild : container.querySelector('svg');
    const bounds = (figure ?? container).getBoundingClientRect();
    return { width: bounds.width, height: bounds.height };
  };
  const failed = (reason: unknown) => {
    error = messageOf(reason);
    options.onError?.(error);
    for (const waiter of waiting) waiter.reject(new Error(error));
    waiting.clear();
  };
  const attempt = (action: () => void) => {
    if (destroyed) return;
    try {
      action();
    } catch (reason) {
      failed(reason);
    }
  };
  const drawn = () => {
    if (destroyed || !renderer) return;
    if (!error) options.onError?.(null);
    options.onDrawn?.({ layout: renderer.layout, ...size() });
    for (const waiter of waiting) waiter.resolve();
    waiting.clear();
  };
  const observer = new MutationObserver(() => attempt(drawn));
  observer.observe(container, { attributes: true, attributeFilter: ['data-oc-render-gen'] });
  const mount = () => {
    if (!create || destroyed) return;
    options.onInspect?.({ preview: null, pinned: [], announcement: '' });
    const mountingFirst = firstMount;
    firstMount = false;
    renderer = create(container, structuredClone(current), {
      ...options,
      interaction,
      selectedElement,
      drawn: () => attempt(drawn),
      failed,
    });
    if (!mountingFirst || !error) {
      error = null;
      options.onError?.(null);
    }
    if (pendingTool) renderer.setPlacementTool?.(pendingTool);
    pendingTool = null;
    if (kind === 'table') drawn();
  };
  const loaded = renderers[kind];
  if (loaded) {
    create = loaded;
    attempt(mount);
  } else {
    const loading = (loadingRenderers[kind] ??=
      kind === 'table' ? import('./table') : kind === 'map' ? import('./map') : import('./chart'));
    void loading.then((module) => {
      renderers[kind] = module.createRenderer;
      create = module.createRenderer;
      attempt(mount);
    }, failed);
  }
  const visualization: MountedVisualization = {
    kind,
    get layout() {
      return renderer?.layout ?? null;
    },
    update(spec, updateOptions) {
      attempt(() => {
        current = spec;
        if (updateOptions && 'selectedElement' in updateOptions)
          selectedElement = updateOptions.selectedElement;
        if (!renderer) {
          mount();
          return;
        }
        try {
          renderer.update(structuredClone(spec), updateOptions);
        } catch (reason) {
          const broken = renderer;
          renderer = null;
          broken.destroy();
          throw reason;
        }
        error = null;
        if (kind !== 'chart')
          options.onInspect?.({
            preview: null,
            pinned: [],
            announcement:
              'The visualization changed. Select an observation to inspect its current values.',
          });
        if (kind === 'table') drawn();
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
    select(element) {
      attempt(() => {
        if (!renderer) return;
        selectedElement = element;
        renderer.select?.(element);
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
    async whenDrawn() {
      await document.fonts.ready;
      if (destroyed) throw new Error('The visualization has been destroyed.');
      if (error) throw new Error(error);
      return new Promise<void>((resolve, reject) => {
        waiting.add({ resolve, reject });
        if (renderer) visualization.update(current);
      });
    },
    size,
    async export(request) {
      if (!renderer || error) throw new Error(error || 'The visualization has not rendered yet.');
      return exportVisualization(renderer.drawn, request, warned);
    },
    destroy() {
      attempt(() => {
        observer.disconnect();
        const mounted = renderer;
        renderer = null;
        destroyed = true;
        for (const waiter of waiting)
          waiter.reject(new Error('The visualization has been destroyed.'));
        waiting.clear();
        mounted?.destroy();
      });
    },
  };
  return visualization;
}
