import { InspectorPanel, SegmentedRow, SelectRow, WalkthroughHistoryButton } from '../../../demo';
import type { Ui } from './export-an-image-ui';
export function Panel({ ui, onUi }: { ui: Ui; onUi: (ui: Ui) => void }) {
  return (
    <InspectorPanel title="Editor">
      <a href="/app/" className="demo-brand" onClick={(event) => event.preventDefault()}>
        OpenStudio
      </a>
      <nav aria-label="Steps" className="demo-tabs">
        {(['Data', 'Visualize', 'Publish'] as const).map((name) => (
          <a
            key={name}
            href={`/app/#/${name.toLowerCase()}`}
            aria-current={ui.step === name.toLowerCase() ? 'step' : undefined}
            aria-disabled={name === 'Data' || undefined}
            title={name === 'Data' ? 'Try this in the editor.' : undefined}
            className="demo-tab"
            onClick={(event) => {
              event.preventDefault();
              if (name !== 'Data')
                onUi({ ...ui, step: name === 'Publish' ? 'publish' : 'visualize' });
            }}
          >
            {name}
          </a>
        ))}
      </nav>
      <div className="walkthrough-toolbar">
        <WalkthroughHistoryButton undo={null} onUndo={() => {}} />
      </div>
      {ui.step === 'publish' ? (
        <div className="grid gap-3 text-caption leading-[18px] [&_.demo-hint]:text-caption [&_.demo-label]:text-label [&_.demo-input]:text-caption [&_.demo-segments]:gap-0 [&_.demo-segments]:border-b-0 [&_.demo-segment]:mb-0 [&_.demo-segment]:border [&_.demo-segment]:border-line-control [&_.demo-segment]:px-2 [&_.demo-segment]:text-caption [&_.demo-segment]:text-ink [&_.demo-segment:has(input:checked)]:bg-ink [&_.demo-segment:has(input:checked)]:text-canvas [&_.demo-segment:has(input:checked)]:border-ink">
          <h3 className="demo-label">Image</h3>
          <span className="demo-label">Format</span>
          <SegmentedRow
            legend="Format"
            value={ui.format}
            options={(['png', 'svg', 'jpg', 'webp'] as const).map((value) => ({
              value,
              label: value === 'webp' ? 'WebP' : value.toUpperCase(),
            }))}
            onChange={(format) => onUi({ ...ui, format })}
          />
          <SelectRow
            label="Size"
            value={ui.size}
            onChange={(size) => onUi({ ...ui, size })}
            options={[
              { value: 'chart', label: 'Chart size' },
              { value: 'phone', label: 'Phone', meta: '320 px' },
              { value: 'tablet', label: 'Tablet', meta: '768 px' },
              { value: 'desktop', label: 'Desktop', meta: '1280 px' },
              { value: 'social', label: 'Social card', meta: '1200 by 630 px' },
              { value: 'square', label: 'Square', meta: '1080 by 1080 px' },
            ]}
          />
          <span className="demo-label">Scale</span>
          <SegmentedRow
            legend="Scale"
            value="2"
            options={[
              { value: '1', label: '1x' },
              { value: '2', label: '2x' },
              { value: '3', label: '3x' },
            ]}
            onChange={() => {}}
            inert
          />
          {ui.format === 'svg' ? (
            <p className="demo-hint">SVG is vector; scale applies to PNG and JPG.</p>
          ) : null}
          <span className="demo-label">Background</span>
          <SegmentedRow
            legend="Background"
            value="theme"
            options={[
              { value: 'theme', label: 'Theme' },
              { value: 'transparent', label: 'Transparent' },
            ]}
            onChange={() => {}}
            inert
          />
          <label className="demo-check">
            <input
              type="checkbox"
              checked={ui.chartOnly}
              onChange={(event) => onUi({ ...ui, chartOnly: event.target.checked })}
            />
            <span>Chart only, without title and footer</span>
          </label>
          <div className="border-line flex justify-end border-t pt-3">
            <button
              type="button"
              className="h-control border-line-control rounded-xs border px-3 text-caption"
              onClick={(event) => event.preventDefault()}
            >
              Export image
            </button>
          </div>
        </div>
      ) : (
        <p className="demo-hint">Open Publish to export this chart.</p>
      )}
    </InspectorPanel>
  );
}
