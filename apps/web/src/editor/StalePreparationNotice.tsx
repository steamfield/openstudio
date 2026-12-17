/**
 * The standing notice for a chart whose recipe cannot produce current rows. The canvas keeps the
 * previous picture for editing; this notice says so on every step and routes to the broken step.
 */

import { brokenSteps } from '@openstudio/core/recipe/broken';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { type JSX, useEffect, useMemo, useRef } from 'react';
import { Button, Notice } from '../ui';
import { splitNoticeMessage } from './commands/run-operation';
import { useEditor } from './EditorProvider';

/** The notice's title, also the first sentence of every preparation problem. */
const STALE_TITLE = 'Showing previous data';

/** How the route button names each kind of step, as in "Review filter". */
const STEP_NOUNS: Record<RecipeStep['kind'], string> = {
  filter: 'filter',
  summarize: 'summary',
  sort: 'sort',
  stack: 'stack',
  derive: 'derived column',
};

/**
 * Explains the stale picture until the recipe is repaired. It has no dismiss button: the state
 * lasts as long as the broken step, and reader exports refuse on their own either way.
 */
export function StalePreparationNotice({ problem }: { problem: string }): JSX.Element {
  const { state, route, navigate, reviewRecipeRef } = useEditor();
  const { source, recipe } = state.history.present;
  const [broken] = useMemo(() => brokenSteps(source, recipe), [source, recipe]);
  const reviewing = useRef(false);
  useEffect(() => {
    if (reviewing.current && route.name === 'data') {
      reviewing.current = false;
      reviewRecipeRef.current?.();
    }
  }, [route.name, reviewRecipeRef]);
  const { body } = splitNoticeMessage(problem);
  return (
    <Notice
      tone="warning"
      title={STALE_TITLE}
      actions={
        broken && (
          <Button
            onPress={() => {
              if (route.name === 'data') {
                reviewRecipeRef.current?.();
                return;
              }
              reviewing.current = true;
              navigate({ name: 'data' });
            }}
          >
            Review {STEP_NOUNS[broken.step.kind]}
          </Button>
        )
      }
    >
      {body}
    </Notice>
  );
}
