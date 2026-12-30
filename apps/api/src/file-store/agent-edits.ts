/**
 * The running server's memory of each chart's last agent batch, in fixed sentences only. Nothing
 * here is saved: a restart, an eviction or a change of the chart's identity forgets it.
 */

import type { ChromeKey } from '@opendata-ai/openchart-core';
import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import type { OperationName } from '@openstudio/core/operations/types';

/** The last committed agent batch on a chart, as a reviewer may read it. */
export interface AgentEdit {
  revision: number;
  /** The name the agent's client reported for itself, cleaned and shortened. */
  client: string;
  /** One fixed description per change, in the order the batch applied them. */
  changes: string[];
}

/** Charts remembered at once; the least recently written is forgotten first. */
export const MAX_CHARTS = 200;
/** Descriptions kept per batch; a longer batch ends with {@link MORE_CHANGES}. */
export const MAX_CHANGES = 50;
const MAX_CLIENT = 40;
/** Marker after the last retained description. */
export const MORE_CHANGES = 'Made more changes';
/** Description for an operation this server does not recognize. */
export const UNKNOWN_CHANGE = 'Changed the chart';
/** Name used when the reported name has no displayable characters. */
export const UNKNOWN_CLIENT = 'Unnamed client';

const CHROME_EDITS: Record<ChromeKey, string> = {
  title: 'Edited the title',
  subtitle: 'Edited the subtitle',
  source: 'Edited the source',
  byline: 'Edited the byline',
  footer: 'Edited the notes',
};

/** A sentence per registered operation; `agent-edits.test.ts` fails when one is missing. */
const DESCRIPTIONS: Readonly<Record<OperationName, string>> = {
  'annotation.add': 'Added an annotation',
  'annotation.remove': 'Removed an annotation',
  'annotation.update': 'Edited an annotation',
  'axis.setAffixes': 'Changed the axis prefix or suffix',
  'axis.setField': 'Changed the column on an axis',
  'axis.setFormat': 'Changed the axis number format',
  'axis.setGrid': 'Changed the grid lines',
  'axis.setIntervalEndpoint': 'Changed an axis interval',
  'axis.setRange': 'Changed the axis range',
  'axis.setScaleType': 'Changed the axis scale',
  'axis.setShown': 'Showed or hid an axis',
  'axis.setTickCount': 'Changed the axis ticks',
  'axis.setTickStep': 'Changed the axis ticks',
  'axis.setTitle': 'Edited an axis title',
  'axis.setZeroBaseline': 'Changed the zero baseline',
  'axis.swap': 'Swapped the axes',
  'bars.setSpacing': 'Changed the bar spacing',
  'canvas.edit': 'Edited the chart on the canvas',
  'chartType.applyFirstSuggestion': 'Chose the suggested chart type',
  'chartType.choose': 'Changed the chart type',
  'colors.setByValue': 'Changed the colors',
  'colors.setField': 'Changed the color column',
  'colors.setHighlight': 'Changed the highlight',
  'colors.setHighlightColor': 'Changed the highlight color',
  'colors.setPalette': 'Changed the color palette',
  'colors.setSeriesColor': 'Changed a series or category color',
  'colors.setSingleColor': 'Changed the color',
  'columns.set': 'Changed the chart columns',
  'columns.setSmallMultiples': 'Changed the small multiples',
  'data.addColumn': 'Added a column',
  'data.clearFilter': 'Cleared the data filter',
  'data.clearSummary': 'Cleared the data summary',
  'data.deleteColumn': 'Deleted a column',
  'data.deleteRows': 'Deleted rows',
  'data.editSource': 'Edited the data source',
  'data.importOpenData': 'Imported data',
  'data.insertRows': 'Inserted rows',
  'data.renameColumn': 'Renamed a column',
  'data.replaceData': 'Replaced the data',
  'data.setCells': 'Edited data cells',
  'data.setColumnHidden': 'Showed or hid a column',
  'data.setColumnType': 'Changed a column type',
  'data.setFilter': 'Changed the data filter',
  'data.setHeaderRow': 'Changed the header row',
  'data.setPreparation': 'Changed the data preparation',
  'data.setSummary': 'Changed the data summary',
  'data.transpose': 'Transposed the data',
  'document.rename': 'Edited the title',
  'document.replaceSpec': 'Replaced the chart settings',
  'labels.setDataLabels': 'Changed the data labels',
  'labels.setEndpointAffixes': 'Changed the end label prefix or suffix',
  'labels.setEndpointLabels': 'Changed the end labels',
  'labels.setFormat': 'Changed the label format',
  'labels.setHighlightedOnly': 'Changed which labels show',
  'labels.setPlacement': 'Changed the label placement',
  'layout.setHeight': 'Changed the chart height',
  'layout.setLogo': 'Changed the logo',
  'layout.setMotion': 'Changed the motion setting',
  'layout.setWatermark': 'Changed the watermark',
  'layout.wobble': 'Changed the hand-drawn style',
  'legend.setPosition': 'Moved the legend',
  'legend.setShown': 'Showed or hid the legend',
  'lines.setInterpolation': 'Changed the line shape',
  'lines.setPoints': 'Changed the line points',
  'lines.setSeriesStyle': 'Changed a line style',
  'lines.setWidth': 'Changed the line width',
  'map.assignRegion': 'Matched a place to a region',
  'map.ignorePlace': 'Ignored an unmatched place',
  'map.setColorScale': 'Changed the map color scale',
  'map.setFeatureIdentifier': 'Changed how regions are matched',
  'map.setFormat': 'Changed the map number format',
  'map.setGeography': 'Changed the map boundaries',
  'map.setKeys': 'Changed how places are matched',
  'map.setMatchColumns': 'Changed the columns matched to places',
  'map.setMeasure': 'Changed the mapped value',
  'map.setPalette': 'Changed the map palette',
  'map.setPlaceIdentifier': 'Changed how places are matched',
  'map.setRegionNames': 'Changed the region names',
  'map.setSymbols': 'Changed the map symbols',
  'map.setTooltip': 'Changed the map tooltip',
  'map.setZoom': 'Changed the map zoom',
  'map.uploadGeography': 'Uploaded map boundaries',
  'mark.setSmallMultiples': 'Changed the small multiples',
  'mark.setStack': 'Changed the stacking',
  'publish.applyFix': 'Applied a publishing fix',
  'published.setColumns': 'Changed the published columns',
  'published.setGetTheData': 'Changed the Get the data link',
  'published.turnOffGetTheData': 'Turned off the Get the data link',
  'recipe.clearFilter': 'Cleared a filter',
  'recipe.derive': 'Added a calculated column',
  'recipe.moveStep': 'Reordered the data steps',
  'recipe.removeStep': 'Removed a data step',
  'recipe.setFilter': 'Changed a filter',
  'recipe.setSort': 'Changed the sort order',
  'recipe.stack': 'Stacked columns into rows',
  'sequence.edit': 'Edited a sequence step',
  'sequence.remove': 'Removed the sequence',
  'sequence.set': 'Changed the sequence',
  'social.reset': 'Reset a size layout',
  'social.setLegendPosition': 'Moved the legend on one size',
  'social.setNoteOffset': 'Moved a note on one size',
  'sorting.setOrder': 'Changed the sort order',
  'table.setPhoneLayout': 'Changed the table phone layout',
  'table.setRowsPerPage': 'Changed the rows per page',
  'table.setSearch': 'Changed the table search',
  'table.setSort': 'Changed the table sort',
  'table.setStickyFirstColumn': 'Changed the sticky first column',
  'table.setTotalRow': 'Changed the total row',
  'table.showColumn': 'Showed a table column',
  'tableColumn.hide': 'Hid a table column',
  'tableColumn.move': 'Moved a table column',
  'tableColumn.moveEarlier': 'Moved a table column',
  'tableColumn.setAlign': 'Changed a column alignment',
  'tableColumn.setCellVisualization': 'Changed a column display',
  'tableColumn.setFormat': 'Changed a column format',
  'tableColumn.setHeading': 'Edited a column heading',
  'tableColumn.setPriority': 'Changed a column priority',
  'tableColumn.setSortable': 'Changed whether a column sorts',
  'tableColumn.setWidth': 'Changed a column width',
  'text.set': 'Edited chart text',
  'text.setAltText': 'Edited the alt text',
  'text.setSourceLink': 'Edited the source link',
  'theme.apply': 'Applied a theme',
  'theme.setDarkMode': 'Changed dark mode',
  'theme.setLocale': 'Changed the number and date locale',
  'tooltip.set': 'Changed the tooltip',
};

/** A fixed sentence for one change; its label and any reference text are never kept. */
export function describeChange(change: Pick<ReplyChange, 'operation' | 'ref'>): string {
  if (change.operation === 'text.set' && change.ref?.startsWith('chrome:')) {
    const key = change.ref.slice('chrome:'.length);
    if (Object.hasOwn(CHROME_EDITS, key)) return CHROME_EDITS[key as ChromeKey];
  }
  return Object.hasOwn(DESCRIPTIONS, change.operation)
    ? DESCRIPTIONS[change.operation as OperationName]
    : UNKNOWN_CHANGE;
}

/** The client's self-reported name with only plain name characters, at most 40 of them. */
export function reportedClient(by: string): string {
  const cleaned = by
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N} ._()+-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CLIENT)
    .trim();
  return cleaned === '' ? UNKNOWN_CLIENT : cleaned;
}

/** One bounded summary per chart, keyed by id, newest write last. */
export class AgentEdits {
  private readonly edits = new Map<string, AgentEdit>();

  /** Replaces the chart's summary with this committed batch. */
  record(
    id: string,
    revision: number,
    origin: { by: string; changes: readonly Pick<ReplyChange, 'operation' | 'ref'>[] },
  ): void {
    if (!origin.changes.length) return;
    const changes = origin.changes.slice(0, MAX_CHANGES).map(describeChange);
    if (origin.changes.length > MAX_CHANGES) changes.push(MORE_CHANGES);
    this.edits.delete(id);
    this.edits.set(id, { revision, client: reportedClient(origin.by), changes });
    for (const oldest of this.edits.keys()) {
      if (this.edits.size <= MAX_CHARTS) break;
      this.edits.delete(oldest);
    }
  }

  /** Returns a detached copy for the caller. */
  get(id: string): AgentEdit | null {
    const edit = this.edits.get(id);
    return edit ? { ...edit, changes: [...edit.changes] } : null;
  }

  /** Drops a summary when its chart identity changes. */
  forget(id: string): void {
    this.edits.delete(id);
  }

  /** Forgets every batch when the store closes. */
  clear(): void {
    this.edits.clear();
  }
}
