/** Dispatches preview mounts to the table, map or chart renderer. */
import type { DataRow, EditTransaction, TableSpec } from '@opendata-ai/openchart-core';
import {
  type ChartInstance,
  createChart,
  createGeoMap,
  createTable,
  type GeoMapInstance,
  type TableInstance,
  type TableMountOptions,
} from '@opendata-ai/openchart-vanilla';
import { messageOf } from '@openstudio/core/errors';
import { chartOf, mapOf, type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import type { RefObject } from 'react';
import type { PreviewProps } from './preview-contract';

/** The renderer currently held by the preview, tagged independently of the requested spec. @throws Never. */
export type PreviewRenderer =
  | { kind: 'chart'; instance: ChartInstance }
  | { kind: 'table'; instance: TableInstance }
  | { kind: 'map'; instance: GeoMapInstance };

type ChartOptions = Pick<
  PreviewProps,
  'interaction' | 'onSelect' | 'onDeselect' | 'selectedElement' | 'onPlacementToolChange'
>;

/** Tables derive their height from their rows; only width changes need a resize. */
function mountTable(
  container: HTMLDivElement,
  spec: TableSpec,
  options: TableMountOptions,
  onFailure: (message: string) => void,
): TableInstance {
  const table = createTable(container, spec, { ...options, autoResize: false });
  let width = container.getBoundingClientRect().width;
  const observer = new ResizeObserver(([entry]) => {
    if (!entry || entry.contentRect.width === width) return;
    width = entry.contentRect.width;
    try {
      table.resize();
    } catch (reason) {
      onFailure(messageOf(reason));
    }
  });
  observer.observe(container);
  return {
    ...table,
    destroy() {
      observer.disconnect();
      table.destroy();
    },
  };
}

/** Creates the renderer for a cloned spec, forwarding interaction through the latest callbacks. @throws From OpenChart when mounting fails. */
export function mountRenderer(
  container: HTMLDivElement,
  spec: SupportedSpec,
  callbacks: RefObject<ChartOptions>,
  inspectRow: (datum: DataRow) => void,
  onEdit: (transaction: EditTransaction) => void,
  tableOptions: Partial<TableMountOptions>,
  onFailure: (message: string) => void,
): PreviewRenderer {
  const table = tableOf(spec);
  if (table)
    return {
      kind: 'table',
      instance: mountTable(
        container,
        table,
        {
          onRowClick: inspectRow,
          darkMode: 'off',
          ...tableOptions,
        },
        onFailure,
      ),
    };
  const map = mapOf(spec);
  if (map)
    return {
      kind: 'map',
      instance: createGeoMap(container, map, {
        onMarkClick: (event) => {
          if (event.data)
            inspectRow(event.name ? { Region: event.name, ...event.data } : event.data);
        },
        darkMode: 'off',
      }),
    };
  const chart = chartOf(spec);
  if (!chart) throw new Error('The preview requires a chart, table or map.');
  return {
    kind: 'chart',
    instance: createChart(container, chart, {
      darkMode: 'off',
      selectionColor: getComputedStyle(container).getPropertyValue('--accent').trim() || undefined,
      interaction: callbacks.current.interaction,
      onEdit,
      onSelect: (element) => callbacks.current.onSelect?.(element),
      onDeselect: (element) => callbacks.current.onDeselect?.(element),
      selectedElement: callbacks.current.selectedElement ?? undefined,
      onPlacementToolChange: (tool) => callbacks.current.onPlacementToolChange?.(tool),
    }),
  };
}
