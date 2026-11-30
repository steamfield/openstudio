/** Mark operation contracts for Refine. */
import { callInput, defineOperation, type RefInput } from './define';
import type { AnyOperationDef } from './types';
/** Mark operations. @throws {Error} Until implemented. */
export const refineMarkOperations = [
  defineOperation({
    name: 'mark.setStack',
    callInput: callInput<{ choice: 'stacked' | 'grouped' | 'percent' }>(),
    parse(_input: unknown): { choice: 'stacked' | 'grouped' | 'percent' } {
      throw new Error('not implemented');
    },
    label() {
      throw new Error('not implemented');
    },
    run() {
      throw new Error('not implemented');
    },
  }),
  defineOperation({
    name: 'bars.setSpacing',
    callInput: callInput<{ percent: number }>(),
    parse(_input: unknown): { percent: number } {
      throw new Error('not implemented');
    },
    label() {
      throw new Error('not implemented');
    },
    run() {
      throw new Error('not implemented');
    },
  }),
  defineOperation({
    name: 'lines.setWidth',
    callInput: callInput<{ width: number }>(),
    parse(_input: unknown): { width: number } {
      throw new Error('not implemented');
    },
    label() {
      throw new Error('not implemented');
    },
    run() {
      throw new Error('not implemented');
    },
  }),
  defineOperation({
    name: 'lines.setSeriesStyle',
    callInput: callInput<{
      ref: RefInput;
      lineStyle?: 'solid' | 'dashed' | 'dotted';
      strokeWidth?: number;
    }>(),
    parse(_input: unknown): {
      ref: RefInput;
      lineStyle?: 'solid' | 'dashed' | 'dotted';
      strokeWidth?: number;
    } {
      throw new Error('not implemented');
    },
    label() {
      throw new Error('not implemented');
    },
    run() {
      throw new Error('not implemented');
    },
  }),
] as const satisfies readonly AnyOperationDef[];
