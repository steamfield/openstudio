import { WalkthroughIsland } from '../../../demo';
import { ASK_ID, ASK_TITLE } from './ask-the-assistant';
import { type AskOptions, useAskTheAssistant } from './use-ask-the-assistant';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';
import '../../../components/landing/agents/agents.css';
export default function AskTheAssistant(options: AskOptions) {
  return <WalkthroughIsland demoId={ASK_ID} title={ASK_TITLE} {...useAskTheAssistant(options)} />;
}
