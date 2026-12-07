import { WalkthroughIsland } from '../../../demo/react/WalkthroughIsland';
import { THEME_ID, THEME_TITLE } from './use-a-theme';
import { type ThemeOptions, useTheme } from './use-theme';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';
import '../../../components/landing/themes/theme-fonts';

export default function UseATheme(options: ThemeOptions) {
  return <WalkthroughIsland demoId={THEME_ID} title={THEME_TITLE} {...useTheme(options)} />;
}
