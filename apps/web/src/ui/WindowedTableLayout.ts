/**
 * A React Aria `TableLayout` that lays out only the rows near the viewport when every row has
 * the same height. The stock layout walks every body row on each rebuild and grows its requested
 * rect with scroll distance, so a long flick over 20,000 rows costs time in proportion to the
 * rows on every frame; this one finds the visible rows by `offset / rowHeight`.
 *
 * It depends on React Aria internals that are not public API, which is why react-aria-components
 * is pinned to an exact version and the grid's speed e2e case guards upgrades:
 * - `layoutIfNeeded(rect)`, overridden to replace `requestedRect` with the viewport plus one
 *   viewport of overscan instead of taking the union with it, and to rebuild `rootNodes`;
 * - `buildRowGroup(y, node)`, overridden to build only the body rows inside `requestedRect`,
 *   plus persisted ones such as the focused row;
 * - `requestedRect`, `rootNodes`, `buildCollection`, `buildChild`, `rowHeight`, `gap`,
 *   `padding` and `virtualizer.persistedKeys`, read or written as protected members;
 * - the private `lastPersistedKeys`, cleared after a rebuild because it caches indexes into the
 *   old children list.
 * Without a fixed `rowHeight`, with a gap, or for any group but the last body, it falls back to
 * the stock layout.
 */

import type { Key } from 'react-aria-components';
import { LayoutInfo, Rect, TableLayout } from 'react-aria-components';

type LayoutNode = ReturnType<TableLayout<unknown>['buildBody']>;

/** Viewports of rows laid out above and below the visible rect, so most scroll frames reuse the layout. */
const OVERSCAN_VIEWPORTS = 1;

/**
 * `TableLayout` whose rebuilds cost the visible rows, not all rows, for fixed-height rows.
 * @throws Never beyond what `TableLayout` throws.
 */
export class WindowedTableLayout<T> extends TableLayout<T> {
  protected override layoutIfNeeded(rect: Rect): void {
    if (!this.requestedRect.containsRect(rect)) {
      // Replace rather than union, so the laid-out area tracks the viewport instead of growing with scroll distance.
      const padY = rect.height * OVERSCAN_VIEWPORTS;
      const padX = rect.width * OVERSCAN_VIEWPORTS;
      this.requestedRect = new Rect(
        Math.max(0, rect.x - padX),
        Math.max(0, rect.y - padY),
        rect.width + 2 * padX,
        rect.height + 2 * padY,
      );
      this.rootNodes = this.buildCollection();
      // Persisted row indexes point into the rebuilt children list, so React Aria must recompute them.
      (this as unknown as { lastPersistedKeys: unknown }).lastPersistedKeys = null;
    }
    super.layoutIfNeeded(rect);
  }

  protected override buildRowGroup(
    y: number,
    node: Parameters<TableLayout<T>['buildRowGroup']>[1],
  ): LayoutNode {
    const { rowHeight } = this;
    const rows = this.collection.rows;
    const isLastBody = node.type === 'tablebody' && rows.at(-1)?.parentKey === node.key;
    if (rowHeight == null || this.gap !== 0 || !isLastBody || !this.virtualizer)
      return super.buildRowGroup(y, node);

    const group = new Rect(this.padding, y, 0, rows.length * rowHeight);
    const layoutInfo = new LayoutInfo('rowgroup', node.key, group);
    const children: LayoutNode[] = [];
    for (const index of this.rowIndexesToBuild(y, rowHeight, node.key)) {
      const child = this.buildChild(
        rows[index],
        this.padding,
        y + index * rowHeight,
        layoutInfo.key,
      );
      child.layoutInfo.parentKey = layoutInfo.key;
      child.index = children.length;
      group.width = Math.max(group.width, child.layoutInfo.rect.width);
      children.push(child);
    }
    return { layoutInfo, children, validRect: group.intersection(this.requestedRect), node };
  }

  /** The body row indexes inside the requested rect, plus persisted rows such as the focused one, in order. */
  private rowIndexesToBuild(y: number, rowHeight: number, bodyKey: Key): number[] {
    const last = this.collection.rows.length - 1;
    const first = Math.max(0, Math.floor((this.requestedRect.y - y) / rowHeight));
    const end = Math.min(last, Math.ceil((this.requestedRect.maxY - y) / rowHeight));
    const indexes = new Set<number>();
    for (let index = first; index <= end; index++) indexes.add(index);
    for (const key of this.virtualizer?.persistedKeys ?? []) {
      const index = this.rowIndexOf(key, bodyKey);
      if (index != null) indexes.add(index);
    }
    return [...indexes].sort((a, b) => a - b);
  }

  /** The body row index holding `key` (a row or one of its cells), or null when it is not in this body. */
  private rowIndexOf(key: Key, bodyKey: Key): number | null {
    let item = this.collection.getItem(key);
    while (item && item.parentKey !== bodyKey)
      item = item.parentKey != null ? this.collection.getItem(item.parentKey) : null;
    return item ? item.index : null;
  }
}
