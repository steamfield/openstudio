import { expect, it } from 'vitest';
import { fitSentence, frameFit } from './embed-compare';

it('says a chart taller than its frame is cut off by the difference', () => {
  expect(fitSentence(frameFit(540, 516))).toBe('The bottom 24 px of the chart is cut off.');
});

it('says a chart shorter than its frame leaves the difference empty', () => {
  expect(fitSentence(frameFit(500, 516))).toBe('16 px of empty space under the chart.');
});

it('says a chart of the frame’s height fits, and ignores a sub-pixel difference', () => {
  expect(fitSentence(frameFit(516, 516))).toBe('The chart fits.');
  expect(fitSentence(frameFit(516.4, 516))).toBe('The chart fits.');
});
