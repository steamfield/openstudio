import { expect } from 'vitest';
import type { TurnEvent } from '../model-client';

/**
 * Compares a turn's events with the expected ones: the non-usage events in order, the usage events
 * apart from them, and that the turn ends with `done`.
 */
export function expectTurn(events: TurnEvent[]) {
  return {
    toEqual(expected: unknown[]) {
      expect(events.filter((event) => event.type !== 'usage')).toEqual(
        expected.filter(
          (event) =>
            !(
              typeof event === 'object' &&
              event !== null &&
              'type' in event &&
              event.type === 'usage'
            ),
        ),
      );
      expect(events.filter((event) => event.type === 'usage')).toEqual(
        expected.filter(
          (event) =>
            typeof event === 'object' &&
            event !== null &&
            'type' in event &&
            event.type === 'usage',
        ),
      );
      expect(events.at(-1)).toMatchObject({ type: 'done' });
    },
  };
}
