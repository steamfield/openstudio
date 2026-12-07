import { WalkthroughIsland } from '../../../demo/react/WalkthroughIsland';
import { PASTE_TABLE_ID, PASTE_TABLE_TITLE } from './paste-a-table';
import { type PasteTableOptions, usePasteTable } from './use-paste-a-table';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';

export default function PasteATable(options: PasteTableOptions) {
  return (
    <WalkthroughIsland
      demoId={PASTE_TABLE_ID}
      title={PASTE_TABLE_TITLE}
      {...usePasteTable(options)}
    />
  );
}
