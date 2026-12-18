/** Table mounting, width-only resizing and authored default sort changes. */
import { adaptTheme, resolveTheme, type TableSpec } from '@opendata-ai/openchart-core';
import { compileTable } from '@opendata-ai/openchart-engine';
import { createTable } from '@opendata-ai/openchart-vanilla';
import { tableOf } from '@openstudio/core/spec-kind';
import type { CreateRenderer } from './renderer';

// The state callback gives us the query but no filtered count. Compile one row
// to get pagination metadata with OpenChart's own number and date matching.
function matchingRows(spec: TableSpec, search: string): string {
  const layout = compileTable(
    structuredClone({ ...spec, pagination: { pageSize: 1 }, totalRow: false }),
    { width: 800, height: 600, search, sort: null, onWarn: () => {} },
  );
  const count = layout.pagination?.totalRows ?? layout.rows.length;
  return `${count} matching ${count === 1 ? 'row' : 'rows'}`;
}

/** Creates the table renderer and its interaction lifecycle.
 * @throws {Error} When the spec has the wrong kind or OpenChart cannot draw it.
 */
export const createRenderer: CreateRenderer = (container, spec, options) => {
  let current = tableOf(spec);
  if (!current) throw new Error('The visualization requires a table spec.');
  let selectedElement = options.selectedElement;
  let interaction = options.interaction;
  let darkMode = options.darkMode;
  let search = '';
  const count = container.ownerDocument.createElement('div');
  count.style.fontSize = 'small';
  // Tables expose no layout. Resolve the same authored theme and device preference
  // for the search count and the embed's download link.
  const colors = () => {
    const theme = resolveTheme(structuredClone(current?.theme));
    const dark =
      darkMode === 'force' ||
      (darkMode === 'auto' &&
        container.ownerDocument.defaultView?.matchMedia('(prefers-color-scheme: dark)').matches);
    return (dark ? adaptTheme(theme) : theme).colors;
  };
  let readerChange: 'search' | 'navigation' | null = null;
  const mount = () => {
    search = '';
    count.textContent = '';
    if (!current) throw new Error('The visualization requires a table spec.');
    return createTable(container, current, {
      darkMode,
      autoResize: false,
      interaction,
      selectedElement,
      onStateChange(state) {
        readerChange = search === state.search ? 'navigation' : 'search';
        search = state.search;
        if (readerChange === 'search') count.textContent = '';
      },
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
  // OpenChart fires onStateChange before replacing the table. Reattach the
  // count after that draw and every redraw, including font and width changes.
  const redraws = new MutationObserver(() => {
    try {
      if (current?.search && search.trim()) {
        const input = container.querySelector<HTMLInputElement>('input[type="search"]');
        if (input?.parentElement) {
          // Keep the count alongside the query when there is room for both.
          Object.assign(input.parentElement.style, {
            display: 'flex',
            alignItems: 'center',
            gap: '0.5em',
            flexWrap: 'wrap',
          });
          input.style.flex = '1 1 10em';
          input.style.minWidth = '0';
          count.textContent ||= matchingRows(current, search);
          count.style.color = colors().neutral.secondary;
          input.after(count);
          // The built-in search announcement only counts rows on this page.
          const live = container.querySelector('[role="status"]');
          if (live && readerChange === 'search')
            live.textContent = `Search found ${count.textContent}.`;
        }
      }
      if (readerChange) options.drawn();
      readerChange = null;
    } catch (reason) {
      options.failed(reason);
    }
  });
  redraws.observe(container, { childList: true });
  return {
    get drawn() {
      return {
        kind: 'table' as const,
        instance: table,
        get colors() {
          return colors();
        },
      };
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
      count.textContent = '';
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
      redraws.disconnect();
      observer.disconnect();
      table.destroy();
    },
  };
};
