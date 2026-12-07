import { WalkthroughIsland } from '../../../demo';
import { ID, TITLE } from './export-an-image';
import { type Options, useShare } from './use-export-an-image';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';
export default function ExportAnImage(options: Options) {
  return <WalkthroughIsland demoId={ID} title={TITLE} {...useShare(options)} />;
}
