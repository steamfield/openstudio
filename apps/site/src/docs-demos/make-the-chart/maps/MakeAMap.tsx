/** The maps docs page's walkthrough island: making a choropleth from a State and Rate table. */
import { WalkthroughIsland } from '../../../demo';
import { MAPS_ID, MAPS_TITLE } from './maps-script';
import { type MakeAMapOptions, useMakeAMap } from './use-make-a-map';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';
import '../../../components/shared/chart-fonts';

export default function MakeAMap(options: MakeAMapOptions) {
  return <WalkthroughIsland demoId={MAPS_ID} title={MAPS_TITLE} {...useMakeAMap(options)} />;
}
