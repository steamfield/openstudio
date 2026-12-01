import { expect, it } from 'vitest';
import { readServerTag } from './location';

it('reads an escaped server tag containing quotes, angle brackets, ampersands and Unicode', () => {
  expect(
    readServerTag(
      '{&quot;token&quot;:&quot;token&quot;,&quot;folder&quot;:&quot;/Charts/\\&quot;&#39;&lt;&gt;&amp;日本語$&amp;&quot;,&quot;version&quot;:&quot;1.2.3&quot;}',
    ),
  ).toEqual({ token: 'token', folder: '/Charts/"\'<>&日本語$&', version: '1.2.3' });
});

it('keeps literal entities in an already decoded tag content', () => {
  const tag = { token: 'token', folder: '/Charts/&quot;&amp;', version: '1' };
  expect(readServerTag(JSON.stringify(tag))).toEqual(tag);
});

it.each([
  null,
  '',
  '{bad',
  'null',
  '[]',
  '{}',
  '{"token":1,"folder":"/","version":"1"}',
  '{"token":"","folder":"/","version":"1"}',
  '{"token":"t","folder":null,"version":"1"}',
  '{"token":"t","folder":"/"}',
  '{"token":"t","folder":"/","version":1}',
])('no usable tag in %j returns null', (content) => {
  expect(readServerTag(content)).toBeNull();
});
