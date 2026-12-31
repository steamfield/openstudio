/** Which fields follow the shared chart and which are placed for one output. */
import { refineOf } from '@openstudio/core/refine/controls';
import { legendPositionOf } from '@openstudio/core/refine/legend-label-controls';
import { legendDormant, noteConflict, socialBreakpoint } from '@openstudio/core/social-layout';
import { chartOf } from '@openstudio/core/spec-kind';
import { useState } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { adjustmentCount, useSocial } from '../../editor/SocialProvider';
import { Button, Dialog, DialogPresence, Section, Segmented, Select } from '../../ui';

const positions = [
  { value: 'auto', label: 'Automatic' },
  { value: 'top', label: 'Top' },
  { value: 'right', label: 'Right' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'top-left', label: 'Top left' },
  { value: 'bottom-right', label: 'Bottom right' },
  { value: 'inline', label: 'Inline' },
] as const;

/** A visible scope choice above local settings or the existing global tabs. */
export function SocialScope() {
  const { social, active, change, layout } = useSocial();
  const count = adjustmentCount(layout);
  return (
    <div className="grid min-w-0 gap-2 border-b border-line px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="type-label text-ink">Edit scope</span>
        <Segmented
          label="Edit scope"
          options={[
            { value: 'size', label: 'This size' },
            { value: 'global', label: 'Global' },
          ]}
          value={social.scope}
          onChange={(scope) => change({ scope, proof: false })}
        />
      </div>
      <p className="type-caption wrap-anywhere text-muted" aria-live="polite">
        {social.scope === 'size'
          ? `${active.name} · ${count === 0 ? 'Using global settings' : count === 1 ? '1 adjustment' : `${count} adjustments`}`
          : `Changes apply across sizes. ${count ? `${active.name} keeps its own placements.` : 'Each size inherits these settings.'}`}
      </p>
    </div>
  );
}

/** Recovery stays accessible even when the adjusted note is no longer visible. */
function Reset({
  annotationId,
  legend = false,
  text,
}: {
  annotationId?: string;
  legend?: boolean;
  text: string;
}) {
  const { active, personal, layout, open } = useSocial();
  const { apply } = useEditor();
  const [confirm, setConfirm] = useState(false);
  const all = !legend && !annotationId;
  const last =
    !personal && active.id.startsWith('custom:') && (all || adjustmentCount(layout) === 1);
  function reset() {
    const field = annotationId
      ? { field: 'note' as const, annotationId }
      : legend
        ? { field: 'legend' as const }
        : { field: 'all' as const };
    apply({ name: 'social.reset', input: { targetId: active.id, ...field } });
    setConfirm(false);
  }
  return (
    <>
      <Button
        variant="text"
        aria-label={all ? 'Reset this size' : `Use global position for ${text}`}
        onPress={() => (all || last ? setConfirm(true) : reset())}
      >
        {all ? 'Reset this size' : 'Use global position'}
      </Button>
      <DialogPresence>
        {confirm && (
          <Dialog
            title={`Reset ${active.name}?`}
            isOpen
            onOpenChange={setConfirm}
            actions={
              <>
                <Button onPress={() => setConfirm(false)}>Cancel</Button>
                {last && (
                  <Button
                    onPress={() => {
                      setConfirm(false);
                      open('copy');
                    }}
                  >
                    Save to my sizes
                  </Button>
                )}
                <Button variant="primary" onPress={reset}>
                  Reset
                </Button>
              </>
            }
          >
            {all
              ? `Remove ${adjustmentCount(layout)} saved adjustment${adjustmentCount(layout) === 1 ? '' : 's'} and follow the global chart.`
              : 'Use the global position.'}
            {last &&
              ' This size is only saved with this chart. Resetting will remove it from the list.'}
          </Dialog>
        )}
      </DialogPresence>
    </>
  );
}

/** Local controls never expose shared text or data as editable. */
export function SocialInspector() {
  const { spec, apply, dispatch, years } = useEditor();
  const { active, layout, change, canMove, social, legendVisible } = useSocial();
  const chart = chartOf(spec);
  const notes = chart?.annotations?.filter((n) => n.type === 'text').filter((n) => n.id) ?? [];
  const conflict = chart && noteConflict(chart, active);
  const legend = chart && refineOf(spec).some((s) => s.operations.includes('legend.setPosition'));
  const hidden = chart && legendDormant(chart, active);
  const suppressed = !hidden && legendVisible === false && !social.proof;
  const fixed = chart?.overrides?.[socialBreakpoint(active)]?.legend?.position;
  return (
    <div className="grid min-w-0">
      {social.proof && (
        <div className="p-3">
          <Button onPress={() => change({ proof: false })}>Return to editing</Button>
        </div>
      )}
      {chart && (
        <Section title="Note positions" meta={String(notes.length)}>
          <p className="type-body text-ink-2">
            {conflict ||
              (!canMove
                ? 'Return to the full chart to move notes.'
                : notes.length
                  ? 'Drag a label on the chart or focus it and use the arrow keys. Shift moves it faster.'
                  : 'Add a text note in Global, then move its label here.')}
          </p>
          {!canMove && (
            <Button
              variant="text"
              onPress={() => dispatch({ type: 'previewYearChanged', year: years.at(-1) ?? '' })}
            >
              Show full chart
            </Button>
          )}
          {notes.map((note) => {
            const saved = layout?.noteOffsets?.find((n) => n.annotationId === note.id);
            return (
              <div key={note.id} className="grid min-w-0 gap-1 border-t border-line pt-2">
                <span className="type-label wrap-anywhere text-ink">{note.text}</span>
                <span className="type-caption text-muted">
                  {saved ? `This size · X ${saved.dx} · Y ${saved.dy}` : 'From Global'}
                </span>
                {saved && <Reset annotationId={note.id} text={note.text} />}
              </div>
            );
          })}
        </Section>
      )}
      {chart && (legend || layout?.legendPosition) && (
        <Section
          title="Legend position"
          meta={layout?.legendPosition ? 'This size' : 'From Global'}
        >
          <Select
            label="Legend position"
            options={positions}
            value={layout?.legendPosition ?? fixed ?? legendPositionOf(chart)}
            isDisabled={!!hidden || suppressed || !!fixed || !canMove || !legend}
            onChange={(position) => {
              change({ proof: false });
              apply({ name: 'social.setLegendPosition', input: { target: active, position } });
            }}
          />
          {hidden && (
            <p className="type-caption text-muted">
              The shared settings hide the legend at this width.
            </p>
          )}
          {suppressed && (
            <p className="type-caption text-muted">
              No legend is visible. Check legend and series labels in Global.
            </p>
          )}
          {fixed && (
            <p className="type-caption text-muted">
              A responsive legend position is set at this width.
            </p>
          )}
          {layout?.legendPosition && <Reset legend text="legend" />}
        </Section>
      )}
      <div className="grid gap-2 border-t border-line p-3">
        {adjustmentCount(layout) > 0 && <Reset text={active.name} />}
        <p className="type-body text-ink-2">
          Data, note text, colors and theme are shared across sizes.
        </p>
        <div>
          <Button variant="secondary" onPress={() => change({ scope: 'global', proof: false })}>
            Edit globally
          </Button>
        </div>
        {active.id.startsWith('custom:') && (
          <p className="type-caption text-muted">
            {layout
              ? 'Saved with chart'
              : 'Your first adjustment saves this size and its name with the chart.'}
          </p>
        )}
      </div>
    </div>
  );
}
