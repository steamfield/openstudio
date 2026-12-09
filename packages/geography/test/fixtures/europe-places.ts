/**
 * A table of European countries, each cell with the world-atlas feature id (ISO 3166-1 numeric) it
 * must resolve to. Kosovo has no ISO numeric code, so its row expects `KOSOVO`, which the test
 * replaces with the id the set gives Kosovo. A null row names a place outside the Europe set.
 */

/** Stands for the id of Kosovo, which the set assigns. */
export const KOSOVO = 'kosovo';

/** One row's place cell and the feature id it must resolve to. */
export type EuropeRow = readonly [place: string, featureId: string | typeof KOSOVO | null];

/** Country names as written in English, with the accents and Unicode forms real tables carry. */
export const EUROPE_BY_NAME_WITH_DIACRITICS: readonly EuropeRow[] = [
  ['Germany', '276'],
  ['France', '250'],
  ['United Kingdom', '826'],
  ['Italy', '380'],
  ['Spain', '724'],
  ['Poland', '616'],
  ['Romania', '642'],
  ['Netherlands', '528'],
  ['Belgium', '056'],
  ['Greece', '300'],
  ['Czechia', '203'],
  ['Portugal', '620'],
  ['Sweden', '752'],
  ['Hungary', '348'],
  ['Austria', '040'],
  ['Belarus', '112'],
  ['Switzerland', '756'],
  ['Bulgaria', '100'],
  ['Serbia', '688'],
  ['Denmark', '208'],
  ['Finland', '246'],
  ['Slovakia', '703'],
  ['Norway', '578'],
  ['Ireland', '372'],
  ['Croatia', '191'],
  ['Bosnia and Herzegovina', '070'],
  ['Albania', '008'],
  ['Lithuania', '440'],
  ['North Macedonia', '807'],
  ['Slovenia', '705'],
  ['Latvia', '428'],
  ['Estonia', '233'],
  ['Türkiye', '792'],
  ['Türkiye', '792'],
  ['Åland Islands', '248'],
  ['Åland Islands', '248'],
  ['Moldova', '498'],
  ['Kosovo', KOSOVO],
  ['Russia', '643'],
  ['Georgia', '268'],
  ['Luxembourg', '442'],
  ['Malta', '470'],
  ['Iceland', '352'],
  ['Cyprus', '196'],
  ['Ukraine', '804'],
  ['Montenegro', '499'],
  ['Faroe Islands', '234'],
  ['Liechtenstein', '438'],
  ['San Marino', '674'],
  ['Vatican City', '336'],
  ['Isle of Man', '833'],
  ['Greenland', null],
];
