/** Chart mounting, interaction and the optional observation reader. */
import { createChart, type ReaderController } from '@opendata-ai/openchart-vanilla';
import { markOf } from '@openstudio/core/chart-type';
import { sequenceProblem } from '@openstudio/core/sequence-problem';
import { chartOf } from '@openstudio/core/spec-kind';
import type { CreateRenderer } from './renderer';

/** Creates the chart renderer and its interaction lifecycle.
 * @throws {Error} When the spec has the wrong kind or OpenChart cannot draw it.
 */
export const createRenderer: CreateRenderer = (container, spec, options) => {
  let current = chartOf(spec);
  if (!current) throw new Error('The visualization requires a chart spec.');
  let diagnostic: string | undefined;
  const refusal = () =>
    new Error(diagnostic ?? 'The sequence does not fit this chart. Check its steps and data.');
  const chart = createChart(container, current, {
    sequence: options.binding,
    onSequenceDiagnostic(issue) {
      diagnostic = sequenceProblem(issue);
      console.warn(diagnostic);
    },
    darkMode: options.darkMode,
    interaction: options.interaction,
    selectionColor: options.selectionColor,
    // The editor can change chart type without replacing this mount.
    get markSelection(): 'mark' | 'series' {
      return options.selectBarMarks && current && markOf(current) === 'bar' ? 'mark' : 'series';
    },
    selectedElement: options.selectedElement ?? undefined,
    onEdit: options.onEdit,
    onSelect: options.onSelect,
    onDeselect: options.onDeselect,
    onPlacementToolChange: options.onPlacementToolChange,
    // OpenChart wires a listener on every mark when the handler exists, so pass it only on request.
    ...(options.onMarkClick ? { onMarkClick: options.onMarkClick } : {}),
  });
  if (options.binding && !chart.sequence) {
    chart.destroy();
    throw refusal();
  }
  let reader: ReaderController | null = null;
  let readerGeneration = 0;
  const stopReader = () => {
    readerGeneration++;
    if (!reader) return;
    reader.destroy();
    reader = null;
    options.onInspect?.({ preview: null, pinned: [], announcement: '' });
  };
  const startReader = () => {
    if (!options.reader || !current) return;
    const generation = ++readerGeneration;
    void import('@opendata-ai/openchart-vanilla')
      .then(({ createReader }) => {
        if (generation !== readerGeneration || !current) return;
        reader = createReader(container, chart, current, (state) => options.onInspect?.(state));
      })
      .catch((cause: unknown) => {
        if (generation === readerGeneration) options.failed(cause);
      });
  };
  if (options.interaction === 'read') startReader();
  return {
    drawn: { kind: 'chart', instance: chart },
    get layout() {
      return chart.layout;
    },
    update(spec, updateOptions) {
      const next = chartOf(spec);
      if (!next) throw new Error('The visualization requires a chart spec.');
      // A refusal retains the old picture. Discard it before updating the reader.
      diagnostic = undefined;
      if (chart.update(next) === false) throw refusal();
      reader?.update(next);
      current = next;
      if (
        updateOptions &&
        'selectedElement' in updateOptions &&
        chart.getInteraction() !== 'read'
      ) {
        const selected = updateOptions.selectedElement;
        if (selected) chart.select(selected, { focus: false });
        else chart.deselect();
      }
    },
    setInteraction(mode) {
      if (chart.getInteraction() === mode) return;
      if (mode !== 'read') stopReader();
      chart.setInteraction(mode);
      if (mode === 'read') startReader();
    },
    select(element, selectOptions) {
      if (chart.getInteraction() === 'read') return;
      if (element) chart.select(element, selectOptions);
      else chart.deselect();
    },
    setPlacementTool(tool) {
      chart.setPlacementTool(tool);
    },
    clearReader() {
      reader?.clear();
    },
    replay() {
      if (chart.sequence) chart.sequence.replay();
      else chart.replayEntrance();
    },
    setDarkMode(mode) {
      chart.setTheme({ darkMode: mode });
    },
    destroy() {
      stopReader();
      chart.destroy();
    },
  };
};
