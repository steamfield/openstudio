import type { DraftFieldProps } from '../../../demo';
import {
  DraftField,
  InspectorPanel,
  SelectRow,
  Tabs,
  ToolButtons,
  useTabIds,
  WalkthroughHistoryButton,
} from '../../../demo';
import type { NotesUi, Tool } from './notes-and-text-ui';
export function NotesPanel({
  ui,
  field,
  undo,
  onUndo,
  onTool,
  phone,
  onPhone,
}: {
  ui: NotesUi;
  field: (key: string, label: string) => DraftFieldProps;
  undo: string | null;
  onUndo: () => void;
  onTool: (tool: Tool | null) => void;
  phone: 'show' | 'notes' | 'hide' | null;
  onPhone: (value: 'show' | 'notes' | 'hide') => void;
}) {
  const ids = useTabIds<string>();
  return (
    <InspectorPanel title="Editor">
      <div className="walkthrough-toolbar">
        <WalkthroughHistoryButton undo={undo} onUndo={onUndo} />
      </div>
      <Tabs
        label="Visualize"
        tabs={[{ id: 'annotate', name: 'Annotate' }]}
        selected="annotate"
        onSelect={() => {}}
        ids={ids}
        className="demo-tabs"
        tabClassName="demo-tab"
      />
      <div
        role="tabpanel"
        id={ids.panel('annotate')}
        aria-labelledby={ids.tab('annotate')}
        className="grid gap-3"
      >
        <h3 className="demo-label">Text</h3>
        <DraftField {...field('title', 'Title')} />
        <DraftField {...field('subtitle', 'Description')} />
        <DraftField {...field('source', 'Source name')} />
        <h3 className="demo-label">Annotations</h3>
        <span className="demo-label">Add</span>
        <ToolButtons
          label="Add a note"
          options={[
            { value: 'text', label: 'Text' },
            { value: 'range', label: 'Range' },
            { value: 'refline', label: 'Line' },
          ]}
          value={ui.tool}
          onChange={onTool}
        />
        <output className="demo-hint">
          {ui.tool === 'range'
            ? 'Drag across the years on the chart to place the range. Esc turns Range off.'
            : ui.tool === 'refline'
              ? 'Click the chart where the vertical line goes. Esc turns Line off.'
              : ui.tool === 'text'
                ? 'Click the chart where the note goes. Esc turns Text off.'
                : 'Double-click the chart where the note goes.'}
        </output>
        {phone ? (
          <>
            <DraftField {...field('note', 'Text')} />
            <SelectRow
              label="On phones"
              options={[
                { value: 'show', label: 'Keep on the chart' },
                { value: 'notes', label: 'Move to the numbered list' },
                { value: 'hide', label: 'Hide on phones' },
              ]}
              value={phone}
              onChange={onPhone}
            />
          </>
        ) : (
          <p className="demo-hint">No notes yet.</p>
        )}
      </div>
    </InspectorPanel>
  );
}
