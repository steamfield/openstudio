/** Which form a link's parameters give, and the links that give none. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ChartLinkError } from './errors';
import { LINK_OPENCHART_MAJOR, linkForm, readChartLink } from './read-link';

const EMPTY = new ChartLinkError(
  'empty',
  'This link has no chart in it. Go back to where you found it and open it again.',
);
const VERSION = new ChartLinkError(
  'version',
  'This chart was made for a newer OpenChart than this Studio reads. Update Studio, or open the link in the hosted one.',
);

/** The error `readChartLink` throws; fails the test when it reads the link. */
function refusalOf(parameters: string): unknown {
  try {
    readChartLink(parameters);
  } catch (error) {
    return error;
  }
  throw new Error('readChartLink accepted the link.');
}

it.each([
  ['openchart=11&spec=&json={}', 'spec'],
  ['json=&spec=abc', 'json'],
  ['openchart=11&bundle=abc', 'none'],
])('identifies the form even when Studio refuses %s', (parameters, form) => {
  expect(linkForm(parameters)).toBe(form);
});

describe('the form a chart link carries', () => {
  it.each([
    ['spec alone', 'spec=q1Yq', { form: 'spec', payload: 'q1Yq' }],
    ['json alone', 'json=%7B%7D', { form: 'json', payload: '%7B%7D' }],
    ['spec before json', 'spec=q1Yq&json=%7B%7D', { form: 'spec', payload: 'q1Yq' }],
    ['an unknown parameter first', 'from=ask&spec=q1Yq', { form: 'spec', payload: 'q1Yq' }],
    ['an unknown parameter last', 'spec=q1Yq&from=ask', { form: 'spec', payload: 'q1Yq' }],
    ['an unknown parameter before json', 'from=ask&json={}', { form: 'json', payload: '{}' }],
    ['the first of a repeated spec', 'spec=q1Yq&spec=AAAA', { form: 'spec', payload: 'q1Yq' }],
    [
      'standard base64, exactly as written',
      'openchart=10&spec=a+b/c+==&from=ask',
      { form: 'spec', payload: 'a+b/c+==' },
    ],
    [
      'an escaped spec, left escaped',
      'spec=a%2Bb%2Fc%3D',
      { form: 'spec', payload: 'a%2Bb%2Fc%3D' },
    ],
    [
      'json with a raw & and =, to the end of the link',
      'openchart=10&json={"title":"R&D = up"}&spec=q1Yq',
      { form: 'json', payload: '{"title":"R&D = up"}&spec=q1Yq' },
    ],
  ])('reads %s', (_name, parameters, link) => {
    expect(readChartLink(parameters)).toEqual(link);
  });

  it.each([
    ['no parameters', ''],
    ['only parameters it does not know', 'openchart=10&from=ask&src=https://example.com'],
    ['an empty spec', 'spec='],
    ['an empty json', 'json='],
    ['a spec with no value', 'spec'],
    ['an empty spec beside a json', 'spec=&json=%7B%7D'],
  ])('refuses a link with %s as empty', (_name, parameters) => {
    expect(refusalOf(parameters)).toStrictEqual(EMPTY);
  });
});

describe('the OpenChart version a chart link asks for', () => {
  const FORMS = [
    ['spec', 'q1Yq'],
    ['json', '%7B%7D'],
  ] as const;

  it.each(FORMS)('reads a %s link for OpenChart 9 or 10', (form, payload) => {
    expect(readChartLink(`openchart=9&${form}=${payload}`)).toEqual({ form, payload });
    expect(readChartLink(`openchart=10&${form}=${payload}`)).toEqual({ form, payload });
  });

  it.each(
    FORMS.flatMap(([form, payload]) =>
      ['11', 'x', ''].map((version) => [version, `${form}=${payload}`]),
    ),
  )('refuses openchart=%s before %s', (version, form) => {
    expect(refusalOf(`openchart=${version}&${form}`)).toStrictEqual(VERSION);
  });

  it('refuses a newer version written after the spec', () => {
    expect(refusalOf('spec=q1Yq&openchart=11')).toStrictEqual(VERSION);
  });

  it('takes the first of a repeated version', () => {
    expect(refusalOf('openchart=11&openchart=10&spec=q1Yq')).toStrictEqual(VERSION);
  });

  it('asks for an update, not a new link, when a newer link uses a form it does not know', () => {
    expect(refusalOf('openchart=11&bundle=q1Yq')).toStrictEqual(VERSION);
  });

  it('is held to the OpenChart engine this Studio installs', () => {
    // The engine exports no version and hides its manifest, so read the installed file.
    const manifest = new URL(
      '../../node_modules/@opendata-ai/openchart-engine/package.json',
      import.meta.url,
    );
    const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string };

    expect(LINK_OPENCHART_MAJOR).toBe(Number(version.split('.')[0]));
  });
});
