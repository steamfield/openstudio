import { expect, it } from 'vitest';
import {
  EDGE_PX,
  fitSentence,
  frameFit,
  MAX_WIDTH_PX,
  MIN_WIDTH_PX,
  widestPage,
  widthAfterKey,
} from './embed-compare';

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

it('offers the widest page that fits the column beside the edge, and the greatest before it is measured', () => {
  expect(widestPage(null, EDGE_PX.fine)).toBe(MAX_WIDTH_PX);
  expect(widestPage(2000, EDGE_PX.fine)).toBe(MAX_WIDTH_PX);
  // The column less the edge and the frame's two rules.
  expect(widestPage(700, EDGE_PX.fine)).toBe(700 - EDGE_PX.fine - 2);
  expect(widestPage(700, EDGE_PX.coarse)).toBe(700 - EDGE_PX.coarse - 2);
  expect(widestPage(100, EDGE_PX.fine)).toBe(MIN_WIDTH_PX);
});

it('moves the edge ten pixels an arrow, fifty with Shift, and to the ends, never past them', () => {
  expect(widthAfterKey('ArrowRight', false, 720, 960)).toBe(730);
  expect(widthAfterKey('ArrowUp', false, 720, 960)).toBe(730);
  expect(widthAfterKey('ArrowLeft', false, 720, 960)).toBe(710);
  expect(widthAfterKey('ArrowDown', false, 720, 960)).toBe(710);
  expect(widthAfterKey('ArrowRight', true, 720, 960)).toBe(770);
  expect(widthAfterKey('ArrowRight', true, 950, 960)).toBe(960);
  expect(widthAfterKey('ArrowLeft', true, 250, 960)).toBe(MIN_WIDTH_PX);
  expect(widthAfterKey('Home', false, 720, 960)).toBe(MIN_WIDTH_PX);
  expect(widthAfterKey('End', false, 720, 800)).toBe(800);
  expect(widthAfterKey('a', false, 720, 960)).toBeNull();
});
