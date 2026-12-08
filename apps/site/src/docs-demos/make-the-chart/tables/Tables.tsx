import { WalkthroughIsland } from '../../../demo';
import { TABLES_ID, TABLES_TITLE } from './tables-script';
import { type TablesOptions, useTables } from './use-tables';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';
import '../../../components/shared/chart-fonts';

export default function Tables(options: TablesOptions) {
  return <WalkthroughIsland demoId={TABLES_ID} title={TABLES_TITLE} {...useTables(options)} />;
}
