/** Holds unfinished cells across chart switches in this library, without saving them in history. */
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Notice } from '../ui';
import { guardUnload } from './unload';

interface Draft {
  id: string;
  title: string;
  message: string;
}

const DraftContext = createContext<{
  drafts: Draft[];
  setDrafts: (update: (all: Draft[]) => Draft[]) => void;
} | null>(null);

/** Keeps each chart's message until dismissed or the library closes, and warns before a reload loses any. */
export function CellDraftsProvider({ children }: { children: ReactNode }) {
  const [drafts, setShown] = useState<Draft[]>([]);
  // Holds a draft from the moment a closing editor hands it over, before it renders here.
  const latest = useRef(drafts);
  const setDrafts = useCallback((update: (all: Draft[]) => Draft[]) => {
    latest.current = update(latest.current);
    setShown(latest.current);
  }, []);
  useEffect(() => guardUnload(() => latest.current.length > 0), []);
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
