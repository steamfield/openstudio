import { WalkthroughIsland } from '../../../demo/react/WalkthroughIsland';
import { FIND_PUBLIC_DATA_ID, FIND_PUBLIC_DATA_TITLE } from './find-public-data';
import { type FindPublicDataOptions, useFindPublicData } from './use-find-public-data';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';
export default function FindPublicData(options: FindPublicDataOptions) {
  return (
    <WalkthroughIsland
      demoId={FIND_PUBLIC_DATA_ID}
      title={FIND_PUBLIC_DATA_TITLE}
      {...useFindPublicData(options)}
    />
  );
}
