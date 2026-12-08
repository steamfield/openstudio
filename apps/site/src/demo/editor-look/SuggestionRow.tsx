/** The question picker and ranked tiles in chart-type/Suggestions.tsx. */
import type { DesignQuestion } from '../../lib/studio-chart-gallery';
import { SelectRow } from './SelectRow';
import { TypeGrid, type TypeGridProps } from './TypeGrid';
export const QUESTION_OPTIONS = [
  { value: 'anything', label: 'Anything' },
  { value: 'comparison', label: 'Comparison' },
  { value: 'change', label: 'Change over time' },
  { value: 'distribution', label: 'Distribution' },
  { value: 'composition', label: 'Parts of a whole' },
  { value: 'relationships', label: 'Relationship' },
] as const;
export function SuggestionRow({
  question,
  onQuestion,
  ...grid
}: Omit<TypeGridProps, 'label' | 'hints'> & {
  question?: DesignQuestion;
  onQuestion: (question: DesignQuestion | undefined) => void;
}) {
  return (
    <>
      <div className="px-3 pt-3 [&>div>span]:text-label [&_button]:text-label">
        <SelectRow
          label="What do you want to show?"
          options={QUESTION_OPTIONS}
          value={question ?? 'anything'}
          onChange={(value) => onQuestion(value === 'anything' ? undefined : value)}
        />
      </div>
      <section className="grid gap-2 px-3 pt-2 pb-3">
        <h4
          aria-level={2}
          className="text-caption font-semibold"
          style={{
            margin: 0,
            fontFamily: 'inherit',
            fontSize: 'var(--text-label)',
            lineHeight: '16px',
            fontWeight: 600,
          }}
        >
          Suggested for your data
        </h4>
        <TypeGrid {...grid} label="Suggested for your data" hints />
      </section>
    </>
  );
}
