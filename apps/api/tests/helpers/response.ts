/** Whole HTTP success assertions shared across accounts and assistant settings fixtures. */
import { expect } from 'bun:test';
export async function expectResponse(response: Response, status: number, body: unknown) {
  expect([response.status, status === 204 ? await response.text() : await response.json()]).toEqual(
    [status, body],
  );
}
