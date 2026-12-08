/** Words theme notices for the chart library's location. */
import type { StoreLocation } from '@openstudio/library/location';

/** Supplies the sentences shared by theme screens and backup feedback. */
export function themeWords(location: StoreLocation) {
  const server = location.kind === 'server';
  const place = server ? `on ${location.host}` : 'in this browser';
  return {
    changed: server
      ? 'This theme was changed by someone else.'
      : 'This theme was changed in another tab.',
    full: server
      ? `The theme was not saved. ${location.host} is out of disk space.`
      : 'The theme was not saved. This browser is out of space; delete charts or themes.',
    unavailable: server
      ? `${location.host} is not answering. Try again in a moment.`
      : 'Themes cannot be saved in this browser right now. Reload the page to try again.',
    missing: `This theme is not ${place}.`,
    missingTitle: `Theme not ${place}`,
    missingChart: (name: string) =>
      `This chart uses “${name}”, which is not ${place}. It keeps its look. Import the theme or choose another to change it.`,
    usage: (name: string, count: number) =>
      count === 0
        ? `No charts ${place} use ${name}.`
        : `${name} is used by ${count} ${count === 1 ? 'chart' : 'charts'} ${place}. They keep their current look, and their Theme section says the theme is gone.`,
    identical: (name: string) => `“${name}” is already ${place}.`,
    collision: (name: string) => `“${name}” is already ${place} with different settings.`,
  };
}
