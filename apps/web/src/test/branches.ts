/** Browser checks for chart bars, columns and their Refine actions. */
import { preview, type Studio } from './visualize-step';

/** The bar or column OpenChart labels with `label`, such as "Central: 8.7k". */
export function bar(studio: Studio, label: string) {
  return preview(studio).getByLabelText(label, { exact: true });
}

/** The Refine group offering the clicked mark's actions. */
export function selectedMark(studio: Studio, noun: 'bar' | 'column' = 'bar') {
  return studio.getByRole('group', { name: `Selected ${noun}`, exact: true });
}

/** The labelled marks enclosed by each selection outline, in drawing order. */
export function outlinedBars(studio: Studio) {
  const paper = preview(studio).element();
  const marks = Array.from(paper.getElementsByTagName('g')).filter((mark) =>
    mark.hasAttribute('aria-label'),
  );
  return Array.from(paper.getElementsByTagName('rect'))
    .filter((rect) => rect.getAttribute('stroke') && rect.getAttribute('fill') === 'transparent')
    .map((rect) => {
      const outline = rect.getBoundingClientRect();
      return marks
        .filter((mark) => {
          const bounds = mark.getBoundingClientRect();
          return (
            outline.left <= bounds.left &&
            outline.right >= bounds.right &&
            outline.top <= bounds.top &&
            outline.bottom >= bounds.bottom
          );
        })
        .map((mark) => mark.getAttribute('aria-label'));
    });
}
