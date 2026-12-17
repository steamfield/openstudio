import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Button as AriaButton, Disclosure, DisclosurePanel, Heading } from 'react-aria-components';
import { Button } from './Button';
import { classes } from './classes';
import { Icon } from './Icon';

/**
 * What marks this disclosure: a canvas selection or a pressed change, which stays until cleared, or
 * with `flash`, an assistant change that opens it, scrolls it into view and flashes its head once,
 * calling `onFlashEnd` when the flash has played or was cut short, or under reduced motion, once the
 * section is in view.
 * @throws Never.
 */
export type SectionMark = (
  | { revealKey: string; clearLabel: string; onClear(): void; flash?: never }
  | { revealKey: string; flash: true; onFlashEnd?(): void }
) & {
  /** A one-shot focus handoff after this section expands. Color inputs keep their caret. */
  focus?: { key: string; field: string; group?: string; selectText?: boolean; onHandled(): void };
};

/** The mark for the immediate section, never its nested disclosures. @throws Never. */
export const SectionMarkContext = createContext<SectionMark | null>(null);

/**
 * Section: the inspector disclosure, React Aria's Disclosure on a `line`
 * hairline with a 32px head (44px on touch), a caret that rotates and an
 * optional muted summary on the right.
 */

/** Props for {@link Section}. @throws Never. */
export interface SectionProps {
  /** The head's text, the name of what is inside, such as "Vertical axis". */
  title: string;
  /** A short muted summary at the head's right, such as "Data order". */
  meta?: string;
  /** Whether the section starts open. Defaults to true. */
  defaultExpanded?: boolean;
  /** The section body, usually {@link Field} rows. Hidden while collapsed. */
  children: ReactNode;
  /** Expand the section and focus its heading, a named field or a specific control. */
  focusRequest?:
    | SectionMark['focus']
    | { key: string; target: RefObject<HTMLElement | null> | 'trigger'; onHandled(): void };
}

const HEAD_CLASSES =
  'type-label-strong flex h-8 w-full cursor-pointer items-center gap-2 px-3 text-left text-ink ' +
  'pointer-coarse:h-control data-hovered:bg-panel ' +
  'data-focus-visible:focus-ring-inset';

function SectionHead({
  triggerRef,
  title,
  meta,
  isExpanded,
  mark,
}: Pick<SectionProps, 'title' | 'meta'> & {
  triggerRef: RefObject<HTMLButtonElement | null>;
  isExpanded: boolean;
  mark: SectionMark | null;
}) {
  const held = mark && !mark.flash ? mark : null;
  const flash = mark?.flash ? mark : null;
  const heading = useRef<HTMLHeadingElement>(null);
  const onFlashEnd = flash?.onFlashEnd;
  // Hiding the inspector mid-flash cancels the animation without an animationend, and React has no
  // onAnimationCancel, so the flash would otherwise stay and replay when the inspector shows again.
  useEffect(() => {
    const element = heading.current;
    if (!element || !onFlashEnd) return;
    const cancelled = (event: AnimationEvent) => {
      if (event.target === element && event.animationName === 'change-flash') onFlashEnd();
    };
    element.addEventListener('animationcancel', cancelled);
    return () => element.removeEventListener('animationcancel', cancelled);
  }, [onFlashEnd]);
  return (
    <Heading
      ref={heading}
      className={classes(
        'flex items-center',
        held && 'bg-panel inset-shadow-section-mark',
        flash && 'change-flash',
      )}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && event.animationName === 'change-flash')
          flash?.onFlashEnd?.();
      }}
    >
      <AriaButton ref={triggerRef} slot="trigger" className={HEAD_CLASSES}>
        <span
          className={classes(
            'text-muted transition-transform duration-fast ease-out',
            isExpanded && 'rotate-90',
          )}
        >
          <Icon name="caret-right" />
        </span>
        {title}
        {!held && meta && <span className="type-caption ml-auto text-muted">{meta}</span>}
      </AriaButton>
      {held && (
        <Button variant="ghost" icon="close" aria-label={held.clearLabel} onPress={held.onClear} />
      )}
    </Heading>
  );
}

/** A collapsible inspector section; its head is a button with `aria-expanded`. @throws Never. */
export function Section({
  title,
  meta,
  defaultExpanded = true,
  children,
  focusRequest,
}: SectionProps) {
  const mark = useContext(SectionMarkContext);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [revealed, setRevealed] = useState<string | undefined>(undefined);
  const [flashKey, setFlashKey] = useState<string | undefined>(undefined);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLDivElement>(null);
  const revealKey = mark?.revealKey ?? focusRequest?.key;
  if (revealKey !== revealed) {
    setRevealed(revealKey);
    if (revealKey !== undefined) setExpanded(true);
    if (mark?.flash) setFlashKey(revealKey);
  }
  useEffect(() => {
    if (revealKey !== undefined) section.current?.scrollIntoView({ block: 'nearest' });
  }, [revealKey]);
  const focus = focusRequest ?? mark?.focus;
  useEffect(() => {
    if (!focus) return;
    // OpenChart focuses its SVG after reporting selection. Wait until that event and the
    // disclosure's expansion finish, and cancel when a newer selection or chart replaces it.
    const frame = requestAnimationFrame(() => {
      if ('target' in focus) {
        if (focus.target === 'trigger') {
          triggerRef.current?.scrollIntoView({ block: 'start' });
          triggerRef.current?.focus({ preventScroll: true });
        } else focus.target.current?.focus();
        focus.onHandled();
        return;
      }
      const scope = focus.group
        ? Array.from(
            section.current?.querySelectorAll<HTMLElement>('[role="group"], fieldset') ?? [],
          ).find((group) => group.getAttribute('aria-label') === focus.group)
        : section.current;
      const controls = scope?.querySelectorAll<HTMLElement>('input, textarea, [role="radiogroup"]');
      const named = Array.from(controls ?? []).find(
        (control) =>
          control.getAttribute('aria-label') === focus.field && control.checkVisibility(),
      );
      const input = named?.matches('[role="radiogroup"]')
        ? named.querySelector<HTMLInputElement>('input:checked')
        : named;
      if (input && !input.closest('[inert]')) {
        input.scrollIntoView({ block: 'nearest' });
        input.focus({ preventScroll: true });
        if (
          focus.selectText !== false &&
          (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) &&
          input.type !== 'radio'
        )
          input.select();
      }
      focus.onHandled();
    });
    return () => cancelAnimationFrame(frame);
  }, [focus]);
  const flash = mark?.flash ? mark : null;
  // Under reduced motion the flash has no animation to end, so it ends once the section is in view.
  useEffect(() => {
    if (flash && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      flash.onFlashEnd?.();
  }, [flash]);
  return (
    <Disclosure
      ref={section}
      isExpanded={expanded}
      onExpandedChange={setExpanded}
      className="group border-t border-line first:border-t-0"
    >
      {({ isExpanded }) => (
        <>
          <SectionHead
            // A new flash remounts the head so its animation plays again; clearing a played flash
            // keeps the head, and the focus inside it.
            key={flashKey}
            triggerRef={triggerRef}
            title={title}
            meta={meta}
            isExpanded={isExpanded}
            mark={mark}
          />
          <DisclosurePanel>
            <SectionMarkContext.Provider value={null}>
              <div className="grid gap-2 px-3 pt-1 pb-3">{children}</div>
            </SectionMarkContext.Provider>
          </DisclosurePanel>
        </>
      )}
    </Disclosure>
  );
}
