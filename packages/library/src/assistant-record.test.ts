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

it('keeps the conversation without accepting an unreadable public source', () => {
  const record = {
    sendRows: false,
    transcript: { entries: [{ role: 'you', id: '1', text: 'Rent by state' }] },
  };
  const source = { datasets: ['hud/rent'], retrievedAt: '2026-01-01', fingerprint: 'a'.repeat(64) };
  for (const acceptedPublicSource of [
    [],
    null,
    { ...source, datasets: [1] },
    { ...source, retrievedAt: false },
    { ...source, fingerprint: null },
  ]) {
    expect(parseAssistantRecord({ ...record, acceptedPublicSource })).toEqual(record);
  }
});

it('keeps a reply without an unreadable local comparison marker', () => {
  const reply = { role: 'assistant', id: '1', status: 'done', text: '', changes: [] };
  expect(
    parseAssistantRecord({
      sendRows: false,
      transcript: { entries: [{ ...reply, comparison: true }] },
    }),
  ).toEqual({ sendRows: false, transcript: { entries: [reply] } });
});

it('saves only the reply id and tool limit of the last request', () => {
  const record = {
    sendRows: false,
    transcript: {
      entries: [
        { role: 'you', id: '1', text: 'Title it Rent' },
        { role: 'assistant', id: '2', text: '', status: 'providerError', changes: [] },
      ],
    },
  };
  const requestMode = { replyId: '2', kind: 'continuation' };
  expect(
    parseAssistantRecord({ ...record, requestMode: { ...requestMode, rows: ['private'] } }),
  ).toEqual({ ...record, requestMode });
  for (const mode of [
    null,
    {},
    { ...requestMode, replyId: '' },
    { ...requestMode, kind: 'other' },
  ]) {
    expect(parseAssistantRecord({ ...record, requestMode: mode })).toEqual(record);
  }
});
