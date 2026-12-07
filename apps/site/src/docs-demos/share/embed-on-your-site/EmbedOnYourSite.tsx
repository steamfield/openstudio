import { WalkthroughIsland } from '../../../demo';
import { ID, TITLE } from './embed-on-your-site';
import { type Options, useShare } from './use-embed-on-your-site';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';
export default function EmbedOnYourSite(options: Options) {
  return <WalkthroughIsland demoId={ID} title={TITLE} {...useShare(options)} />;
}
