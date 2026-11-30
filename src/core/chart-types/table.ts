/** Build and fit behavior for tables. */

import { visibleFields } from '../composition';
import { rowKeyOf } from './build-base';
import type { ChartTypeBehavior } from './types';

/** The table implementation. */
export const tableBehaviors: Record<'table', ChartTypeBehavior> = {
  table: {
    fits: () => undefined,
    build(spec) {
      return {
        data: spec.data,
        fields: spec.fields,
        chrome: spec.chrome,
        theme: spec.theme,
        watermark: spec.watermark,
        animation: spec.animation,
        type: 'table',
        rowKey: rowKeyOf(spec),
        mobileLayout: 'priority',
        search: true,
        pagination: { pageSize: 10 },
        columns: visibleFields(spec).map((field, index) => ({
          key: field,
          label: field,
          sortable: true,
          priority: index < 2 ? 1 : 2,
        })),
      };
    },
  },
};
