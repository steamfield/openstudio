import { parseEnvelope } from './parse';

/** The error `parseEnvelope` throws for `value`; fails the test when it accepts the value. */
export function refusal(value: unknown): Error {
  try {
    parseEnvelope(value);
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
  throw new Error('parseEnvelope accepted the value.');
}
