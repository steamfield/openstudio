/** The names the feature index reports for regions, which the match report and undo labels read. */
import { describe, expect, it } from 'vitest';
import { featureIndex } from './feature-index';

/** Two Maryland regions the atlas names "Baltimore", as enrich writes them, and one with no name. */
const BALTIMORES = {
  features: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: '24005',
        geometry: null,
        properties: {
          name: 'Baltimore',
          codes: ['24005'],
          aliases: ['Baltimore County'],
          parent: '24',
          displayName: 'Baltimore County',
        },
      },
      {
        type: 'Feature',
        id: '24510',
        geometry: null,
        properties: {
          name: 'Baltimore',
          codes: ['24510'],
          aliases: ['Baltimore city'],
          parent: '24',
          displayName: 'Baltimore city',
        },
      },
      { type: 'Feature', id: '24001', geometry: null, properties: { name: 'Allegany' } },
      { type: 'Feature', id: '24003', geometry: null, properties: {} },
    ],
  },
};

describe('featureIndex names', () => {
  it('reports the display name where a region has one, else its name, else its id', () => {
    expect(featureIndex(BALTIMORES).features).toEqual([
      { id: '24005', name: 'Baltimore County' },
      { id: '24510', name: 'Baltimore city' },
      { id: '24001', name: 'Allegany' },
      { id: '24003', name: '24003' },
    ]);
  });

  it('still finds a region by its plain name, which the display name does not replace', () => {
    const index = featureIndex(BALTIMORES);

    expect({
      plain: index.lookup('Baltimore'),
      county: index.lookup('Baltimore County'),
      city: index.lookup('baltimore city'),
    }).toEqual({ plain: ['24005', '24510'], county: ['24005'], city: ['24510'] });
  });
});
