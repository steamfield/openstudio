import { WalkthroughIsland } from '../../../demo';
import { HIGHLIGHT_ID, HIGHLIGHT_TITLE } from './highlight-and-color';
import { type HighlightOptions, useHighlightAndColor } from './use-highlight-and-color';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';

export default function HighlightAndColor(options: HighlightOptions) {
  return (
    <WalkthroughIsland
      demoId={HIGHLIGHT_ID}
      title={HIGHLIGHT_TITLE}
      {...useHighlightAndColor(options)}
    />
  );
}
