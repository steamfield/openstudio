import { WalkthroughIsland } from '../../../demo/react/WalkthroughIsland';
import { NOTES_ID, NOTES_TITLE } from './notes-and-text';
import { type NotesOptions, useNotesAndText } from './use-notes-and-text';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';
export default function NotesAndText(options: NotesOptions) {
  return <WalkthroughIsland demoId={NOTES_ID} title={NOTES_TITLE} {...useNotesAndText(options)} />;
}
