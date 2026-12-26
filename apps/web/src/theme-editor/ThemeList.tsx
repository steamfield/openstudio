import type { ListedTheme } from '../themes/theme-library';
import { ColorChips, GridList } from '../ui';
export function ThemeList({
  items,
  selected,
  counts,
  onSelect,
}: {
  items: ListedTheme[];
  selected: string | null;
  counts: ReadonlyMap<string, number>;
  onSelect(id: string): void;
}) {
  return (
    <GridList
      label="Themes"
      items={items}
      selectedKey={selected}
      onSelectionChange={onSelect}
      renderRow={(item) => (
        <span className="flex items-center gap-2">
          <ColorChips colors={item.swatches} />
          <span className="grid min-w-0 gap-1">
            <span className="type-body-strong truncate">{item.name}</span>
            <span className="type-caption text-muted">
              {item.builtIn
                ? 'Built in'
                : item.source === 'folder'
                  ? 'From this folder'
                  : !item.selectable
                    ? item.unreadable === 'newer'
                      ? 'Newer version'
                      : 'Damaged'
                    : counts.get(item.id)
                      ? `${counts.get(item.id)} ${counts.get(item.id) === 1 ? 'chart' : 'charts'}`
                      : 'No charts'}
            </span>
          </span>
        </span>
      )}
    />
  );
}
