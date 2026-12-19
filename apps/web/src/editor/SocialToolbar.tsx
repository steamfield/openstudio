/** Switches output mode without rewriting device widths or single-image settings. */
import { Button, Segmented, Select } from '../ui';
import { useEditor } from './EditorProvider';
import { adjustmentCount, useSocial } from './SocialProvider';
import { socialRatio } from './social-size-draft';

/** The toolbar and Image panel control one shared mode. */
export function SocialMode({ publish = false }: { publish?: boolean }) {
  const { state } = useEditor();
  const { social, unavailable, change } = useSocial();
  return (
    <Segmented
      label={publish ? 'Image output' : 'Preview mode'}
      fullWidth={publish}
      isDisabled={state.exporting}
      value={social.enabled ? 'social' : 'devices'}
      options={[
        { value: 'devices', label: publish ? 'Single image' : 'Devices' },
        {
          value: 'social',
          label: publish ? 'Social sizes' : 'Social',
          isDisabled: !!unavailable,
          disabledReason: unavailable,
        },
      ]}
      onChange={(mode) => change({ enabled: mode === 'social' })}
    />
  );
}

/** Exact pixels are independent of the zoom and the logical chart width. */
export function SocialToolbar() {
  const { social, targets, active, change, open, personal, layout, displayName } = useSocial();
  const { route, state } = useEditor();
  const layouts = state.history.present.socialLayouts;
  const { width, height } = active;

  const busy = state.exporting;
  const publish = route.name === 'publish';
  const count = adjustmentCount(layout);
  return (
    <>
      <div className="w-54 max-w-full">
        <Select
          label="Preview size"
          value={active.id}
          isDisabled={busy}
          options={targets.map((t) => {
            const n = adjustmentCount(layouts?.find((l) => l.target.id === t.id));
            return {
              value: t.id,
              label: displayName(t),
              meta: `${t.width} by ${t.height}${n ? ` · ${n} adjustment${n === 1 ? '' : 's'}` : ''}`,
            };
          })}
          onChange={(activeId) => change({ activeId })}
        />
      </div>
      <span className="type-data text-ink-2">
        {width} by {height} px · {socialRatio(width, height)}
      </span>
      {!publish && (
        <Button variant="secondary" isDisabled={busy} onPress={() => open('new')}>
          New size
        </Button>
      )}
      {active.id.startsWith('custom:') && (
        <Button variant="text" isDisabled={busy} onPress={() => open(personal ? 'edit' : 'copy')}>
          {personal ? 'Edit size' : 'Save to my sizes'}
        </Button>
      )}
      {!publish && (
        <Button variant="ghost" onPress={() => change({ proof: !social.proof, scope: 'size' })}>
          {social.proof ? 'Back to editing' : 'Preview export'}
        </Button>
      )}
      {publish && (
        <span className="type-caption text-muted">
          {count ? `${count} adjustment${count === 1 ? '' : 's'}` : 'Global'}
        </span>
      )}
    </>
  );
}

/** Identify the destination of an edit even with the inspector hidden. */
export function SocialHint() {
  const {
    active,
    social,
    show,
    warning,
    checked,
    targets,
    change,
    proof,
    liveWarning,
    displayName,
  } = useSocial();
  const affected = targets.find((t) => t.id === social.historyChange?.id);
  const { route } = useEditor();
  return (
    <p className="type-caption text-muted" aria-live="polite">
      <strong className="text-ink-2">
        {show ? 'Export preview' : social.scope === 'size' ? 'This size' : 'Global'} ·{' '}
        {displayName(active)}
      </strong>
      {route.name === 'publish' &&
        !checked.includes(active.id) &&
        ' · The size in view is unchecked.'}
      {!show &&
        (social.scope === 'global'
          ? ' · Showing shared settings without size adjustments.'
          : ' · Layout changes apply only to this size.')}
      {active.height * 9 === active.width * 16 &&
        active.id.startsWith('builtin:') &&
        ' Includes space for app controls. Check placement before posting.'}
      {social.historyChange && (
        <span className="block wrap-anywhere text-ink">
          <span>{social.historyChange.label}</span>
          {affected && (
            <Button
              variant="text"
              onPress={() =>
                change({ activeId: affected.id, scope: 'size', historyChange: undefined })
              }
            >
              View {affected.name}
            </Button>
          )}
        </span>
      )}
      {!show && liveWarning && (
        <span role="alert" className="block text-danger">
          {liveWarning}
        </span>
      )}
      {proof.advisory && <span className="block text-ink">{proof.advisory}</span>}
      {warning && <span className="block text-ink">{warning}</span>}
    </p>
  );
}
