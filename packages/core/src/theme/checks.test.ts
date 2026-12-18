import { contrastRatio } from '@opendata-ai/openchart-core';
import { describe, expect, test } from 'vitest';
import { paletteFlags } from './checks';

describe('palette flags', () => {
  test('leaves a clean palette unflagged', () => {
    expect(paletteFlags({ categorical: ['#000000', '#0000ff'], background: '#ffffff' })).toEqual([
      { kind: 'contrast', index: 0, ratio: 1, mode: 'dark' },
      { kind: 'contrast', index: 1, ratio: 2.3, mode: 'dark' },
    ]);
  });
  test('names both swatches of a red-green pair', () => {
    expect(paletteFlags({ categorical: ['#d62728', '#2ca02c'], background: '#ffffff' })).toEqual([
      { kind: 'similar', index: 0, partner: 1, mode: undefined },
      { kind: 'similar', index: 1, partner: 0, mode: undefined },
    ]);
  });
  test('does not flag a distinguishable near miss', () => {
    expect(paletteFlags({ categorical: ['#2f8f5b', '#c4403a'], background: '#ffffff' })).toEqual(
      [],
    );
  });
  test('reports a low contrast ratio rounded to one decimal', () => {
    expect(paletteFlags({ categorical: ['#c9a227'], background: '#ffffff' })).toEqual([
      { kind: 'contrast', index: 0, ratio: 2.4, mode: 'light' },
    ]);
  });
  test('does not flag the 3:1 boundary', () => {
    const background = 'rgb(0.4522%,0.4522%,0.4522%)';
    const color = 'rgb(35.095315910023956%,35.095315910023956%,35.095315910023956%)';
    expect(contrastRatio(color, background)).toBe(3);
    expect(paletteFlags({ categorical: [color], background })).toEqual([]);
  });
  test('checks and names both modes when a dark background is authored', () => {
    expect(
      paletteFlags({
        categorical: [{ light: '#000000', dark: '#222222' }],
        background: { light: '#ffffff', dark: '#000000' },
      }),
    ).toEqual([{ kind: 'contrast', index: 0, ratio: 1.3, mode: 'dark' }]);
  });
  test('checks explicit dark categorical colors with a plain background', () => {
    expect(
      paletteFlags({ background: '#ffffff', categorical: [{ light: '#000000', dark: '#222222' }] }),
    ).toEqual([{ kind: 'contrast', index: 0, ratio: 1.2, mode: 'dark' }]);
  });
  test('rounds a ratio below three down instead of reporting 3.0', () => {
    expect(paletteFlags({ categorical: ['#969696'], background: '#ffffff' })).toEqual([
      { kind: 'contrast', index: 0, ratio: 2.9, mode: 'light' },
    ]);
  });
  test('uses the engine dark palette when the categorical palette is unauthored', () => {
    // OpenChart 10's default series stay apart under protanopia and deuteranopia in both modes.
    expect(paletteFlags({ background: { light: '#ffffff', dark: '#000000' } })).toEqual([]);
    // The same white canvas in both modes flags only the pale dark-mode series.
    expect(paletteFlags({ background: { light: '#ffffff', dark: '#ffffff' } })).toEqual([
      { kind: 'contrast', index: 0, ratio: 1.9, mode: 'dark' },
      { kind: 'contrast', index: 1, ratio: 1.4, mode: 'dark' },
      { kind: 'contrast', index: 3, ratio: 1.3, mode: 'dark' },
      { kind: 'contrast', index: 4, ratio: 2.3, mode: 'dark' },
    ]);
  });
  test('skips an unresolvable partner', () => {
    expect(
      paletteFlags({ categorical: ['#000000', 'not-a-color'], background: '#ffffff' }),
    ).toEqual([{ kind: 'contrast', index: 0, ratio: 1, mode: 'dark' }]);
  });
  test('checks translucent swatches for similarity against a transparent background', () => {
    expect(
      paletteFlags({
        categorical: ['rgba(214,39,40,0.5)', 'rgba(44,160,44,0.5)'],
        background: 'transparent',
      }),
    ).toEqual([
      { kind: 'similar', index: 0, partner: 1, mode: undefined },
      { kind: 'similar', index: 1, partner: 0, mode: undefined },
    ]);
  });
  test('combines contrast warnings in both modes using the lower ratio', () => {
    expect(
      paletteFlags({
        categorical: [{ light: '#c9a227', dark: '#222222' }],
        background: { light: '#ffffff', dark: '#000000' },
      }),
    ).toEqual([{ kind: 'contrast', index: 0, ratio: 1.3, mode: undefined }]);
  });
});
