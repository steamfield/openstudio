/** A broken optional draft never costs the member their transcript. */
import { expect, it } from 'vitest';
import { parseAssistantRecord } from './assistant-record';

it('discards a blank message or missing digest without losing the conversation', () => {
  const record = {
    sendRows: false,
    transcript: { entries: [{ role: 'you', id: '1', text: 'Rent by state' }] },
  };
  const continuation = { brief: ['Rent by state'], source: 'a'.repeat(64), rows: 9, columns: 2 };
  expect(parseAssistantRecord({ ...record, continuation })).toEqual({ ...record, continuation });
  for (const invalid of [{ brief: [' '] }, { source: '' }, { brief: ['Valid', null] }])
    expect(
      parseAssistantRecord({ ...record, continuation: { ...continuation, ...invalid } }),
    ).toEqual(record);
});
