/** Complete control cases for the Refine destination. */
import type { OperationName } from '@openstudio/core/operations/types';
import type { Check } from '../hand-editable-checks';
/** The refine destination control cases. */
export const refineChecks: Partial<Record<OperationName, Check[]>> = {
  'axis.swap': [
    {
      role: 'text',
      name: 'profit is across and revenue is up. Swapping exchanges X and Y in Columns.',
      value: '',
    },
  ],
  'sorting.setOrder': [
    {
      role: 'radio',
      name: 'By hand',
      scope: { role: 'radiogroup', name: /^Column order(?: |$)/ },
      value: true,
    },
  ],
  'map.setPlaceIdentifier': [
    { role: 'button', name: 'Country Place identifier', value: 'Country' },
  ],
  'map.setFeatureIdentifier': [{ role: 'textbox', name: 'Feature identifier', value: 'iso_a3' }],
  'map.setMeasure': [{ role: 'button', name: 'Population Map measure', value: 'Population' }],
  'map.setFormat': [
    { role: 'button', name: 'Custom · ,.1f Number format', value: 'Custom · ,.1f' },
  ],
  'map.setPalette': [{ role: 'button', name: 'blue Map palette', value: 'blue' }],
  'map.setColorScale': [
    {
      role: 'radio',
      name: 'Steps',
      scope: { role: 'radiogroup', name: 'Scale' },
      value: true,
    },
    {
      role: 'radio',
      name: 'Equal counts',
      scope: { role: 'radiogroup', name: 'Split by' },
      value: true,
    },
    { role: 'textbox', name: 'Number of steps', value: '5' },
    { role: 'textbox', name: 'Midpoint', value: '0' },
  ],
  'map.setZoom': [{ role: 'checkbox', name: 'Allow reader zoom & pan', value: true }],
  'map.setGeography': [{ role: 'text', name: 'Source: US Census Bureau cartographic boundaries, via us-atlas', value: '' }],
  'map.setMatchColumns': [{ role: 'button', name: 'State Places', value: 'State' }],
  'map.assignRegion': [{ role: 'text', name: 'All 3 places matched.', value: '' }],
  'map.setSymbols': [
    {
      role: 'radio',
      name: 'Region centers',
      scope: { role: 'radiogroup', name: 'Place symbols at' },
      value: true,
    },
  ],
  'map.setTooltip': [{ role: 'button', name: 'State, Rate Tooltip', value: 'State, Rate' }],
  'map.setKeys': [{ role: 'switch', name: 'Legend', value: false }],
  'map.ignorePlace': [{ role: 'button', name: 'Left off the map (1)', value: '' }],
  'axis.setTitle': [{ role: 'textbox', name: 'Y axis title', value: 'Revenue ($)' }],
  'axis.setShown': [
    {
      role: 'checkbox',
      name: 'Show axis',
      scope: { role: 'group', name: /^Horizontal axis(?: |$)/ },
      value: false,
    },
  ],
  'axis.setFormat': [
    {
      role: 'textbox',
      name: 'Decimals',
      scope: { role: 'group', name: /^Vertical axis(?: |$)/ },
      value: '1',
    },
    {
      role: 'checkbox',
      name: 'Thousands separator',
      scope: { role: 'group', name: /^Vertical axis(?: |$)/ },
      value: true,
    },
  ],
  'axis.setZeroBaseline': [
    {
      role: 'button',
      name: 'Include zero Zero baseline',
      scope: { role: 'group', name: /^Vertical axis(?: |$)/ },
      value: 'Include zero',
    },
  ],
  'axis.setScaleType': [
    {
      role: 'checkbox',
      name: 'Log scale',
      scope: { role: 'group', name: /^Vertical axis(?: |$)/ },
      value: true,
    },
  ],
  'axis.setTickStep': [
    {
      role: 'textbox',
      name: 'Tick interval',
      scope: { role: 'group', name: /^Vertical axis(?: |$)/ },
      value: '0.5',
    },
  ],
  'axis.setRange': [
    { role: 'textbox', name: 'Range minimum', value: '0' },
    { role: 'textbox', name: 'Range maximum', value: '100' },
  ],
  'axis.setTickCount': [
    {
      role: 'textbox',
      name: 'Number of ticks',
      scope: { role: 'group', name: /^Horizontal axis(?: |$)/ },
      value: '2',
    },
  ],
  'axis.setGrid': [
    {
      role: 'radio',
      name: 'Off',
      scope: { role: 'group', name: /^Horizontal axis(?: |$)/ },
      value: true,
    },
  ],
  'axis.setAffixes': [
    { role: 'textbox', name: 'Axis prefix', value: '$' },
    { role: 'textbox', name: 'Axis suffix', value: ' million' },
  ],
  'labels.setEndpointLabels': [{ role: 'button', name: 'Shown Endpoint labels', value: 'Shown' }],
  'labels.setEndpointAffixes': [
    { role: 'textbox', name: 'Endpoint prefix', value: '$' },
    { role: 'textbox', name: 'Endpoint suffix', value: ' million' },
  ],
  'labels.setDataLabels': [{ role: 'switch', name: 'Show values', value: true }],
  'labels.setFormat': [
    { role: 'button', name: 'Custom · ,.1f Label format', value: 'Custom · ,.1f' },
    { role: 'textbox', name: 'Prefix', value: '$' },
    { role: 'textbox', name: 'Suffix', value: ' million' },
  ],
  'labels.setPlacement': [{ role: 'radio', name: 'Inside', value: true }],
  'labels.setHighlightedOnly': [
    { role: 'checkbox', name: 'Label highlighted bars only', value: true },
  ],
  'legend.setPosition': [{ role: 'radio', name: 'Inline', value: true }],
  'legend.setShown': [{ role: 'radio', name: 'Hidden', value: true }],
  'lines.setInterpolation': [{ role: 'radio', name: 'Steps', value: true }],
  'lines.setPoints': [{ role: 'radio', name: 'None', value: true }],
  'lines.setWidth': [{ role: 'textbox', name: 'Line width', value: '0.5' }],
  'lines.setSeriesStyle': [{ role: 'button', name: 'Dashed Acme line style', value: 'Dashed' }],
  'bars.setSpacing': [{ role: 'slider', name: 'Bar spacing', value: '0' }],
  'mark.setStack': [{ role: 'radio', name: 'Stacked', value: true }],
  'colors.setByValue': [
    {
      role: 'radio',
      name: 'Value',
      scope: { role: 'radiogroup', name: /^Color by(?: |$)/ },
      value: true,
    },
    { role: 'button', name: 'Blues Value palette', value: 'Blues' },
  ],
  'colors.setHighlightColor': [{ role: 'textbox', name: 'Highlight color', value: '#ff8800' }],
  'colors.setSeriesColor': [{ role: 'textbox', name: 'Acme color', value: '#aabbcc' }],
  'colors.setPalette': [{ role: 'button', name: 'Blues Palette', value: 'Blues' }],
  'colors.setSingleColor': [{ role: 'textbox', name: 'Bar color', value: '#0099ff' }],
  'colors.setHighlight': [
    { role: 'checkbox', name: 'Highlight Acme', value: true },
    { role: 'checkbox', name: 'Highlight Other', value: true },
  ],
};
