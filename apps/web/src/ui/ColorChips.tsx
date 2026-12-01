/** Three separate theme swatches; an empty palette reserves the same width for unreadable rows. */
export function ColorChips({ colors }: { colors: readonly string[] }) {
  return (
    <span aria-hidden="true" className="flex h-4 w-8.5 shrink-0 gap-0.5">
      {colors.slice(0, 3).map((color, index) => (
        <span
          key={`${index}-${color}`}
          className="h-4 w-2.5 shrink-0 border border-swatch-edge"
          style={{ backgroundColor: color }}
        />
      ))}
    </span>
  );
}
