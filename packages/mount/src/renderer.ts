/** The loaded OpenChart renderer and its kind-specific lifecycle. */

import type { ChartLayout, ResolvedTheme } from '@opendata-ai/openchart-core';
import type { ChartInstance, GeoMapInstance, TableInstance } from '@opendata-ai/openchart-vanilla';
import type { SequenceBinding } from '@opendata-ai/openchart-vanilla/sequence';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import type { MountedVisualization, MountOptions } from './index';

/** The OpenChart instance tagged for kind-specific export dispatch. */
export type DrawnRenderer =
  | { kind: 'chart'; instance: ChartInstance }
  | { kind: 'table'; instance: TableInstance; readonly colors: ResolvedTheme['colors'] }
  | { kind: 'map'; instance: GeoMapInstance };

/** The shared lifecycle implemented by a loaded chart, table or map. */
export interface Renderer {
  drawn: DrawnRenderer;
  readonly layout: ChartLayout | null;
  update: MountedVisualization['update'];
  destroy(): void;
  setDarkMode: MountedVisualization['setDarkMode'];
  setInteraction?(mode: MountOptions['interaction']): void;
  select?: MountedVisualization['select'];
  setPlacementTool?: MountedVisualization['setPlacementTool'];
  clearReader?(): void;
  replay?(): void;
}

/** Host options plus signals for draws and failures raised by a renderer. */
export interface RendererOptions extends MountOptions {
  binding?: SequenceBinding;
  drawn(): void;
  failed(reason: unknown): void;
}

/** Creates a renderer for a cloned spec after its kind has loaded. */
export type CreateRenderer = (
  container: HTMLElement,
  spec: SupportedSpec,
  options: RendererOptions,
) => Renderer;
