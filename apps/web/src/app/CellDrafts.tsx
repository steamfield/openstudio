/** Holds unfinished cells across chart switches in this library, without saving them in history. */
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useContext,
  useState,
} from 'react';
import { Notice } from '../ui';

interface Draft {
  id: string;
  title: string;
  message: string;
}

const DraftContext = createContext<{
  drafts: Draft[];
  setDrafts: Dispatch<SetStateAction<Draft[]>>;
} | null>(null);

/** Keeps each chart's message until dismissed or the library closes. */
export function CellDraftsProvider({ children }: { children: ReactNode }) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  return <DraftContext.Provider value={{ drafts, setDrafts }}>{children}</DraftContext.Provider>;
}

/**
 * Accesses the drafts for the current library.
 * @throws Error outside the library provider.
 */
export function useCellDrafts() {
  const context = useContext(DraftContext);
  if (!context) throw new Error('Cell drafts need a CellDraftsProvider.');
  return context;
}

/** Shows interrupted edits together with the chart each came from. */
export function CellDraftNotices() {
  const { drafts, setDrafts } = useCellDrafts();
  return drafts.map((draft) => (
    <div key={draft.id} className="max-h-40 shrink-0 overflow-y-auto wrap-anywhere">
      <Notice
        tone="warning"
        title={`Unsaved cell edits in ${draft.title}`}
        onDismiss={() => setDrafts((all) => all.filter((entry) => entry !== draft))}
      >
        <span className="whitespace-pre-wrap">{draft.message}</span>
      </Notice>
    </div>
  ));
}
