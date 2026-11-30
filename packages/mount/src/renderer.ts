/** The loaded OpenChart renderer and its kind-specific lifecycle. */
import type { ChartLayout } from '@opendata-ai/openchart-core';
import type { ChartInstance, GeoMapInstance, TableInstance } from '@opendata-ai/openchart-vanilla';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import type { MountedVisualization, MountOptions } from './index';

export type DrawnRenderer =
  | { kind: 'chart'; instance: ChartInstance }
  | { kind: 'table'; instance: TableInstance }
  | { kind: 'map'; instance: GeoMapInstance };

export interface Renderer {
  drawn: DrawnRenderer;
  readonly layout: ChartLayout | null;
  update: MountedVisualization['update'];
  destroy(): void;
  setInteraction?(mode: MountOptions['interaction']): void;
  select?: MountedVisualization['select'];
  setPlacementTool?: MountedVisualization['setPlacementTool'];
  clearReader?(): void;
  replay?(): void;
}

export interface RendererOptions extends MountOptions {
  drawn(): void;
  failed(reason: unknown): void;
}

export type CreateRenderer = (
  container: HTMLElement,
  spec: SupportedSpec,
  options: RendererOptions,
) => Renderer;
