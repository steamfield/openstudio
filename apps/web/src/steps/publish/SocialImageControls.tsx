/** The active proof and the batch checklist are independent. */
import { imageTitle } from '@openstudio/core/export-options';
import { MAX_SOCIAL_FILES, socialFiles } from '@openstudio/core/social-files';
import { useEffect, useRef } from 'react';
import { useAssistantAvailable } from '../../assistant/useAssistantAvailable';
import { useEditor } from '../../editor/EditorProvider';
import { adjustmentCount, useSocial } from '../../editor/SocialProvider';
import { selectActionVariant } from '../../editor/state/selectors';
import { Button, Checkbox } from '../../ui';

/** Social images inside Publish's existing Image section. */
export function SocialImageControls() {
  const canAsk = useAssistantAvailable();
  const { state, navigate, dispatch, stalePreparation } = useEditor();
  const { targets, active, checked, change, toggle, open, proof, progress, failure, displayName } =
    useSocial();
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (row.current?.dataset.size === active.id) row.current.scrollIntoView({ block: 'nearest' });
  }, [active.id]);
  const project = state.history.present;
  const count = checked.length;
  const plan = count ? socialFiles(imageTitle(project), targets, checked) : null;
  const busy = state.exporting;
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="type-label text-ink-2">Choose sizes</span>
        <Button variant="text" isDisabled={busy} onPress={() => open('new')}>
          New size
        </Button>
      </div>
      <ul className="max-h-[min(42vh,24rem)] divide-y divide-line overflow-y-auto border-y border-line">
        {targets.map((target) => {
          const { id, width, height } = target;
          const name = displayName(target);
          const inView = id === active.id;
          const selected = checked.includes(id);
          const changes = adjustmentCount(project.socialLayouts?.find((l) => l.target.id === id));
          const status =
            inView && proof.error
              ? 'Needs review'
              : changes
                ? `${changes} adjustment${changes === 1 ? '' : 's'}`
                : 'Global';
          return (
            <li
              key={id}
              data-size={id}
              ref={inView ? row : undefined}
              className={`flex min-w-0 items-center gap-1 px-1 py-1 ${inView ? 'bg-panel' : ''}`}
            >
              <div className="min-w-0 flex-1 wrap-anywhere">
                <Checkbox
                  label={name}
                  value={selected}
                  isDisabled={busy || (!selected && count >= MAX_SOCIAL_FILES)}
                  onChange={() => toggle(id)}
                />
                <div className="type-caption pl-6 text-muted">
                  {width} by {height} · {status}
                </div>
              </div>
              <Button
                variant="text"
                aria-current={inView || undefined}
                aria-label={inView ? `In view ${name}` : `Preview ${name}`}
                isDisabled={busy}
                onPress={() => {
                  if (!inView) change({ activeId: id });
                }}
              >
                {inView ? 'In view' : 'Preview'}
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span aria-live="polite" className="type-label text-ink">
          {count ? `${count} PNG ${count === 1 ? 'image' : 'images'}` : 'Choose at least one size.'}
        </span>
        <Button
          variant="text"
          isDisabled={busy}
          onPress={() => navigate({ name: 'visualize', tab: 'annotate' })}
        >
          Edit layout
        </Button>
      </div>
      {canAsk && state.access !== 'viewer' && (
        <Button
          variant="secondary"
          isDisabled={!count || busy || !!stalePreparation}
          onPress={() => {
            const sizes = targets
              .filter(({ id }) => checked.includes(id))
              .map((target) => `${displayName(target)} (${target.width} by ${target.height} px)`);
            const list = new Intl.ListFormat('en').format(sizes);
            dispatch({
              type: 'assistantRequested',
              reviewSizes: true,
              text: `Review ${list}. Render each size and check for clipping and overlap. Adjust notes and legends for that size only, then recheck. If images are off, give me a checklist.`,
              checks: [],
            });
          }}
        >
          Review sizes with assistant
        </Button>
      )}
      {count >= MAX_SOCIAL_FILES && (
        <p className="type-caption text-muted">Choose up to 8 sizes.</p>
      )}
      {plan && <p className="type-data wrap-anywhere text-muted">{plan.name}</p>}
      {progress && <output className="type-body text-ink">{progress}</output>}
      {(failure || stalePreparation || proof.error) && (
        <p role="alert" className="type-body wrap-anywhere text-ink">
          {failure ?? stalePreparation ?? proof.error}
        </p>
      )}
    </div>
  );
}

/** The primary download stays in reach while scrolling the Publish panel. */
export function SocialDownload() {
  const { state, primaryAction, stalePreparation } = useEditor();
  const { active, checked, proof, progress, failure, download, cancel } = useSocial();
  const count = checked.length;
  const previewChecked = checked.includes(active.id);
  const blocked =
    state.exporting ||
    !count ||
    !proof.render ||
    !!stalePreparation ||
    (previewChecked && !!(proof.pending || proof.error));
  return (
    <div className="ml-auto flex items-center gap-2">
      {count > 1 && <span className="type-caption text-muted">{count} images</span>}
      <Button
        variant={selectActionVariant(primaryAction, 'social')}
        isDisabled={blocked}
        onPress={() => void download()}
      >
        {failure ? 'Try again' : count > 1 ? 'Download ZIP' : 'Download PNG'}
      </Button>
      {progress && <Button onPress={cancel}>Cancel</Button>}
    </div>
  );
}
