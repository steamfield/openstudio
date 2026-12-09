import { describe, expect, it } from 'vitest';
import { describeToolAgreement } from '../../../test/tool-agreement';
import { REFINE_GROUP } from './index';

const EXPECTED_REFINE_OPERATIONS = [
  'axis.setAffixes',
  'axis.setField',
  'axis.setFormat',
  'axis.setGrid',
  'axis.setIntervalEndpoint',
  'axis.setRange',
  'axis.setScaleType',
  'axis.setShown',
  'axis.setTickCount',
  'axis.setTickStep',
  'axis.setTitle',
  'axis.setZeroBaseline',
  'axis.swap',
  'bars.setSpacing',
  'colors.setByValue',
  'colors.setField',
  'colors.setHighlight',
  'colors.setHighlightColor',
  'colors.setPalette',
  'colors.setSeriesColor',
  'colors.setSingleColor',
  'labels.setDataLabels',
  'labels.setEndpointAffixes',
  'labels.setEndpointLabels',
  'labels.setFormat',
  'labels.setHighlightedOnly',
  'labels.setPlacement',
  'legend.setPosition',
  'legend.setShown',
  'lines.setInterpolation',
  'lines.setPoints',
  'lines.setSeriesStyle',
  'lines.setWidth',
  'map.assignRegion',
  'map.ignorePlace',
  'map.setColorScale',
  'map.setFeatureIdentifier',
  'map.setFormat',
  'map.setGeography',
  'map.setKeys',
  'map.setMatchColumns',
  'map.setMeasure',
  'map.setPalette',
  'map.setPlaceIdentifier',
  'map.setSymbols',
  'map.setTooltip',
  'map.setZoom',
  'mark.setSmallMultiples',
  'mark.setStack',
  'sorting.setOrder',
] as const;

describe('refine tool specs', () => {
  it('exposes the exact allowlist of 50 refine operations', () => {
    expect(Object.keys(REFINE_GROUP).sort()).toEqual([...EXPECTED_REFINE_OPERATIONS]);
  });

  describeToolAgreement('refine group agreement', REFINE_GROUP);
});
