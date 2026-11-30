/** Dispatches preview mounts to the table, map or chart renderer. */
import type { ChartSpec, DataRow, EditTransaction } from '@opendata-ai/openchart-core';
import {
  createChart,
  createGeoMap,
  createTable,
  type TableMountOptions,
} from '@opendata-ai/openchart-vanilla';
import type { RefObject } from 'react';
import type { SupportedSpec } from '../../core/spec-kind';
import type { PreviewProps } from './preview-contract';

type ChartOptions = Pick<
  PreviewProps,
  'interaction' | 'onSelect' | 'onDeselect' | 'selectedElement' | 'onPlacementToolChange'
>;

/** Creates the renderer for a cloned spec, forwarding interaction through the latest callbacks. @throws From OpenChart when mounting fails. */
export function mountRenderer(
  container: HTMLDivElement,
  spec: SupportedSpec,
  callbacks: RefObject<ChartOptions>,
  inspectRow: (datum: DataRow) => void,
  onEdit: (transaction: EditTransaction) => void,
  tableOptions: Partial<TableMountOptions>,
) {
  if ('type' in spec && spec.type === 'table')
    return createTable(container, spec, {
      onRowClick: inspectRow,
      darkMode: 'off',
      ...tableOptions,
    });
  if ('type' in spec && spec.type === 'map')
    return createGeoMap(container, spec, {
      onMarkClick: (event) => {
        if (event.data) inspectRow(event.name ? { Region: event.name, ...event.data } : event.data);
      },
      darkMode: 'off',
    });
  return createChart(container, spec as ChartSpec, {
    darkMode: 'off',
    selectionColor: getComputedStyle(container).getPropertyValue('--accent').trim() || undefined,
    interaction: callbacks.current.interaction,
    onEdit,
    onSelect: (element) => callbacks.current.onSelect?.(element),
    onDeselect: (element) => callbacks.current.onDeselect?.(element),
    selectedElement: callbacks.current.selectedElement ?? undefined,
    onPlacementToolChange: (tool) => callbacks.current.onPlacementToolChange?.(tool),
  });
}
