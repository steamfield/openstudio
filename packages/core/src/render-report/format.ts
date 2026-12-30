import type { RenderReport } from './report';

/** Keep every list readable while saying how much was omitted. */
function list<T>(items: readonly T[], describe: (item: T) => string): string[] {
  const lines = items.slice(0, 12).map(describe);
  if (items.length > 12) lines.push(`and ${items.length - 12} more`);
  return lines;
}

const quote = (text: string) => JSON.stringify(text.length > 120 ? `${text.slice(0, 120)}…` : text);

/** Facts in drawing order, with checks and actionable spec paths after each layout. */
export function formatReport(report: RenderReport): string {
  const lines: string[] = [];
  if (report.estimated)
    lines.push(
      'Text widths are estimated. Sizes are check viewports only. File bounds are unavailable.',
    );
  if (report.altText) lines.push(report.altText);
  lines.push(
    ...list(
      report.fallbackFonts,
      ({ wanted, drawn }) => `Drawn with ${drawn} in place of ${wanted}.`,
    ),
  );
  if (report.failure) {
    lines.push(`Could not draw this ${report.kind}: ${report.failure.message}`);
    lines.push(
      ...list(
        report.failure.problems.filter((problem) => problem !== report.failure?.message),
        (problem) => problem,
      ),
    );
  }
  for (const size of report.sizes) {
    lines.push(
      '',
      size.image ??
        `${size.size.id} (${Math.round(size.size.width)} x ${Math.round(size.size.height)} px)`,
    );
    lines.push(
      ...list(
        size.chrome,
        (item) =>
          `${item.part}: ${quote(item.text)}; ${item.lines} ${item.lines === 1 ? 'line' : 'lines'}${item.truncated ? ', truncated' : ''}`,
      ),
    );
    lines.push(
      ...list(
        size.axes,
        (axis) =>
          `${axis.axis} axis${axis.title === undefined ? '' : ` ${quote(axis.title)}`}: ${list(axis.tickLabels, quote).join(', ')}${axis.angle === undefined ? '' : `; angle ${Math.round(axis.angle)}°`}`,
      ),
    );
    lines.push(
      ...list(
        size.series,
        (item) =>
          `Series ${quote(item.name)} ${item.color}: ${item.marks} marks; labels ${item.labelsDrawn} drawn, ${item.labelsHidden} hidden`,
      ),
    );
    const legend = size.legend?.directLabels
      ? 'none (series labelled at line ends)'
      : size.legend
        ? list(size.legend.entries, quote).join(', ')
        : 'none';
    lines.push(`Legend: ${legend}`);
    lines.push(
      ...list(size.annotations, (item) => {
        const box = item.drawn;
        const position = box
          ? `x ${Math.round(box.x)}, y ${Math.round(box.y)}, ${Math.round(box.width)} x ${Math.round(box.height)} px${item.reason ? `; ${item.reason}` : ''}`
          : (item.reason ?? 'not drawn');
        return `Annotation ${item.index}: ${quote(item.text)}; ${position}`;
      }),
    );
    if (size.table) {
      const table = size.table;
      lines.push(
        `Table: ${table.rowsShown} of ${table.rows} ${table.rows === 1 ? 'row' : 'rows'}; columns ${list(table.columns, (column) => `${quote(column.name)}${column.format ? ` (${column.format})` : ''}`).join(', ')}; phone overflow: ${table.overflowsPhone ? 'yes' : 'no'}`,
      );
    }
    if (size.map) {
      lines.push(`Map: ${size.map.regions} regions`);
      lines.push(...list(size.map.warnings, (warning) => `Map warning: ${warning}`));
      // An empty chart layout check says nothing about map data or matching.
      if (!size.checks.length) continue;
    }
    lines.push(
      ...(size.checks.length
        ? list(size.checks, (check) => {
            const fix = check.fix
              ? `; Advice: ${check.fix.label}; ${list(check.fix.changes, (change) => change).join('; ')}`
              : '';
            return `Check ${check.severity} ${check.code}: ${check.message}${fix}; path ${check.path}`;
          })
        : ['Checks: none']),
    );
  }
  if (report.paletteFlags.length) {
    lines.push('', 'Palette flags:');
    lines.push(
      ...list(report.paletteFlags, (flag) => {
        const mode = flag.mode ? ` (${flag.mode})` : '';
        return flag.kind === 'similar'
          ? `Color ${flag.index} is similar to color ${flag.partner} under colorblind simulation${mode}.`
          : `Color ${flag.index} has contrast ${flag.ratio}:1 against the background${mode}.`;
      }),
    );
  }
  return lines.join('\n');
}
