/** Checks d3-time-format strings that Refine and table operations accept. */

/** Complete d3-time-format directives and escaped percent signs. */
const DATE_DIRECTIVE = /%%|%[-_0]?[aAbBcdefgGHIjLmMpqQsSuUVwWxXyYZ]/g;

/** Whether all directives are known and at least one formats a date. @throws Never. */
export function isDateFormat(format: string): boolean {
  let hasDate = false;
  const literal = format.replace(DATE_DIRECTIVE, (directive) => {
    if (directive !== '%%') hasDate = true;
    return '';
  });
  return hasDate && !literal.includes('%');
}
