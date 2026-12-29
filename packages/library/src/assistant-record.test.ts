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

it('drops invalid row choices without reviving a legacy grant or losing the transcript', () => {
  const record = {
    sendRows: false,
    transcript: { entries: [{ role: 'you', id: 'a', text: 'Check prices' }] },
  };
  const rowScope = {
    version: 1,
    owner: 'member',
    chart: 'chart',
    destination: 'openai',
    source: 'snapshot',
    via: 'public',
  };
  const on = { ...record, rowChoice: 'on', rowScope };
  expect(parseAssistantRecord({ ...on, sendRows: true })).toEqual(on);
  for (const change of [
    { rowChoice: 'yes' },
    { rowChoice: null },
    { rowScope: undefined },
    { rowScope: { ...rowScope, owner: '' } },
    { rowScope: { ...rowScope, version: 2 } },
    { rowScope: { ...rowScope, via: 'once' } },
  ]) {
    expect(parseAssistantRecord({ ...on, sendRows: true, ...change })).toEqual(record);
  }
  expect(parseAssistantRecord({ ...record, sendRows: true })).toEqual({
    ...record,
    sendRows: true,
  });
});
