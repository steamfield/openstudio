/** Table mounting, width-only resizing and authored default sort changes. */
import { createTable } from '@opendata-ai/openchart-vanilla';
import { tableOf } from '@openstudio/core/spec-kind';
import type { CreateRenderer } from './renderer';

/** Creates the table renderer and its interaction lifecycle.
 * @throws {Error} When the spec has the wrong kind or OpenChart cannot draw it.
 */
export const createRenderer: CreateRenderer = (container, spec, options) => {
  let current = tableOf(spec);
  if (!current) throw new Error('The visualization requires a table spec.');
  let selectedElement = options.selectedElement;
  let interaction = options.interaction;
  let darkMode = options.darkMode;
  const mount = () => {
    if (!current) throw new Error('The visualization requires a table spec.');
    return createTable(container, current, {
      darkMode,
      autoResize: false,
      interaction,
      selectedElement,
      selectionColor: options.selectionColor,
      onSelect(element) {
        selectedElement = element;
        options.onSelect?.(element);
      },
      onDeselect() {
        selectedElement = null;
        options.onDeselect?.(null);
      },
      onRowClick: (datum) =>
        options.onInspect?.({
          preview: null,
          pinned: [
            { observation: JSON.stringify(datum), persistent: false, datum, state: 'visible' },
          ],
          announcement: 'Observation pinned.',
        }),
    });
  };
  let table = mount();
  let width = container.getBoundingClientRect().width;
  const observer = new ResizeObserver(([entry]) => {
    if (!entry || entry.contentRect.width === width) return;
    width = entry.contentRect.width;
    try {
      table.resize();
      options.drawn();
    } catch (reason) {
      options.failed(reason);
    }
  });
  observer.observe(container);
  return {
    get drawn() {
      return { kind: 'table' as const, instance: table };
    },
    layout: null,
    update(spec, updateOptions) {
      const next = tableOf(spec);
      if (!next) throw new Error('The visualization requires a table spec.');
      table.update(next, updateOptions);
      if (
        next.sort?.column !== current?.sort?.column ||
        next.sort?.direction !== current?.sort?.direction
      )
        table.setState({ sort: next.sort ?? null });
      current = next;
      if (updateOptions && 'selectedElement' in updateOptions)
        selectedElement = updateOptions.selectedElement;
    },
    setDarkMode(mode) {
      darkMode = mode;
      table.setTheme({ darkMode: mode });
    },
    setInteraction(mode) {
      if (interaction === mode) return;
      // OpenChart exposes table interaction only at mount.
      table.destroy();
      interaction = mode;
      table = mount();
    },
    select(element) {
      if (JSON.stringify(selectedElement ?? null) === JSON.stringify(element)) return;
      selectedElement = element;
      if (current) table.update(current, { selectedElement });
    },
    destroy() {
      observer.disconnect();
      table.destroy();
    },
  };
};
