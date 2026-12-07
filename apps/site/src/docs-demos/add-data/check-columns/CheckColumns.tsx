import { WalkthroughIsland } from '../../../demo/react/WalkthroughIsland';
import { CHECK_COLUMNS_ID, CHECK_COLUMNS_TITLE } from './check-columns';
import { type CheckColumnsOptions, useCheckColumns } from './use-check-columns';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';

export default function CheckColumns(options: CheckColumnsOptions) {
  return (
    <WalkthroughIsland
      demoId={CHECK_COLUMNS_ID}
      title={CHECK_COLUMNS_TITLE}
      {...useCheckColumns(options)}
    />
  );
}
