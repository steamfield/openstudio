/**
 * Which world countries make up the Europe set. Data only; their names, codes and aliases are the
 * world set's rows in `world.ts`.
 */

/**
 * The UN geoscheme's Europe as world-atlas draws it (Gibraltar and Svalbard have no feature of
 * their own), plus Cyprus, Turkey, Georgia, Armenia, Azerbaijan and Kosovo, by world feature id.
 */
export const EUROPE_COUNTRY_IDS: ReadonlySet<string> = new Set([
  // Northern Europe: Åland, Denmark, Estonia, Faroe Islands, Finland, Guernsey, Iceland, Ireland,
  // Isle of Man, Jersey, Latvia, Lithuania, Norway, Sweden, United Kingdom
  '248',
  '208',
  '233',
  '234',
  '246',
  '831',
  '352',
  '372',
  '833',
  '832',
  '428',
  '440',
  '578',
  '752',
  '826',
  // Eastern Europe: Belarus, Bulgaria, Czechia, Hungary, Moldova, Poland, Romania, Russia,
  // Slovakia, Ukraine
  '112',
  '100',
  '203',
  '348',
  '498',
  '616',
  '642',
  '643',
  '703',
  '804',
  // Southern Europe: Albania, Andorra, Bosnia and Herzegovina, Croatia, Greece, Holy See, Italy,
  // Malta, Montenegro, North Macedonia, Portugal, San Marino, Serbia, Slovenia, Spain, Kosovo
  '008',
  '020',
  '070',
  '191',
  '300',
  '336',
  '380',
  '470',
  '499',
  '807',
  '620',
  '674',
  '688',
  '705',
  '724',
  'KOS',
  // Western Europe: Austria, Belgium, France, Germany, Liechtenstein, Luxembourg, Monaco,
  // Netherlands, Switzerland
  '040',
  '056',
  '250',
  '276',
  '438',
  '442',
  '492',
  '528',
  '756',
  // Beyond the geoscheme's Europe: Cyprus, Turkey, Georgia, Armenia, Azerbaijan
  '196',
  '792',
  '268',
  '051',
  '031',
]);

/** Russia's id. The Europe set draws it but leaves it out of the fit, so the rest fills the frame. */
export const RUSSIA_ID = '643';
