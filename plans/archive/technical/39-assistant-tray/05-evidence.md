# RFC 39.5 · Keep reader-facing claims tied to evidence

> **Status** · DRAFT
>
> **Product plan** · [39.5 Keep reader-facing claims tied to evidence](../../39-assistant-tray/05-evidence.md), cases E1, E2, E3
>
> **Design boards** · No board yet. The interface is proposed.
>
> **Depends on** · disclosure and rows permission from [39.2](02-sharing.md)
>
> **Written against** · main at 01d3d9c1, OpenChart 10.0.2

## Summary

Derive a small set of source facts from the accepted query, allow a mapped year heading in a chart label, and calculate comparisons in core. These checks can guarantee specific facts and calculations. They cannot prove arbitrary prose.

## Current state

The following behavior is visible in the current code.

- `DataOrigin` stores SQL, parameters, datasets and retrieval time ([types.ts:63-75](../../../../packages/core/src/project-format/types.ts#L63-L75)). Data revision sends the query ([open-data-revision.ts:72-74](../../../../apps/web/src/assistant/open-data-revision.ts#L72-L74)). `packages/core/src/assistant/context.ts` never reads `dataOrigin`, so ordinary chat and candidates do not receive its period.
- `outlineQuery` binds parameters and separates top-level conditions. It says it is display-only and does not validate SQL ([query-outline.ts:3](../../../../packages/core/src/opendata/query-outline.ts#L3)).
- Figure checks remove column names from text before looking for numbers, except names made only of digits ([figures.ts:127-129](../../../../packages/core/src/assistant/figures.ts#L127-L129)). A figure is then supported when any column contains it ([figures.ts:193-194](../../../../packages/core/src/assistant/figures.ts#L193-L194)). Running `checkFigures` on R refused both “2024” and “QA | Sales by region, 2024,” reproducing E2.
- The check covers operation text, candidate titles and captions, and suggestions ([figures.ts:205-216](../../../../packages/core/src/assistant/figures.ts#L205-L216), [tool-execution.ts:185-188](../../../../packages/assistant/src/tool-execution.ts#L185-L188), [tool-execution.ts:163-167](../../../../packages/assistant/src/tool-execution.ts#L163-L167)). It does not check final chat prose.
- `compute_rows` can calculate R's row differences when rows are allowed. With rows off it refuses the same detail calculation ([compute.ts:158-161](../../../../packages/core/src/assistant/compute.ts#L158-L161)).

## Design

### Modules and boundaries

#### E1 · verified source facts

Add pure `packages/core/src/opendata/source-facts.ts`. Its result is used by chart context, candidates, figure checks and 39.3's stale-label check.

```ts
type Coverage =
  | { kind: 'values'; values: string[] }
  | { kind: 'range'; from: string; to: string; bounds: '[]' | '[)' | '(]' | '()' };

interface SourceFacts {
  title: string;
  datasets: string[];
  retrievedAt: string;
  period:
    | { kind: 'verified'; field: string; coverage: Coverage; basis: 'filter' | 'rows' }
    | { kind: 'unavailable'; reason: 'notStated' | 'ambiguous' | 'conflicting' };
}
```

Measure and unit come from the current field label and metadata, when present. Scope is reported as known column values or as unavailable. The parser does not try to describe every SQL condition in English.

Keep source filters and observed coverage as separate facts. Derive observed coverage from a visible date or year field using the editor's date parser. Reject invalid calendar dates. Independently read a filter only when all these conditions hold.

- One outer SELECT reads one named dataset directly, with no WITH, set operation or subquery.
- The condition is joined by top-level AND, outside NOT and OR.
- One unambiguous field has a recognized time name, such as `year` or `date`.
- Its bound value uses equality, a finite `IN` list, `BETWEEN`, or matching lower and upper limits.
- All conditions on that field agree and produce a non-empty period.

Comments, strings, selected constants and unrelated fields are not evidence. A year in a dataset name is not evidence either. `year = 2024 OR state = 'Hawaii'` is ambiguous. `year = 2024 AND year = 2023` is conflicting. Parse structured token conditions. Do not run regular expressions over rendered SQL. Share the tokenizer with `outlineQuery`, while keeping that function display-only.

Intersect the constraints, preserving exclusive bounds and gaps. An IN list of 2022 and 2024 supplies no evidence for 2023. Check comparable source rows against the filter before chart filtering. A contradiction blocks the combined claim and displays both facts for inspection. A narrower visible subset is valid. Never send the list of raw dates as a substitute for a summary.

A query alone is evidence for a period only when linked to this accepted snapshot through [39.2](02-sharing.md), independently of whether the author shares rows. For a copied project or unverified origin, show the saved filter as unverified, use observable coverage if available and never let the query vouch for the rows. An accepted equality filter establishes that returned rows had `year = 2024`, assuming OpenData executed the accepted SQL correctly. It does not establish whether the agency calls that a survey, fiscal or calendar year. Display “Year: 2024” unless dataset metadata names the kind. For a range, say “Filtered to 2019–2021” because the filter alone does not prove that every endpoint has data.

| Later event | Facts |
| --- | --- |
| Chart filter or sort | Keep the source period. Rows also give visible coverage |
| Compatible reimport | Derive again from the new query |
| Source cell, row or column edit | Existing operations remove `dataOrigin`. Period becomes unavailable unless rows contain it |
| Undo or Redo | Derive from the restored project |
| Unsupported or old query | Keep the source title and any observed coverage. Mark the filter period unavailable |

Add facts to `buildContext`, not raw SQL or parameters. Disclosure in 39.2 lists “source name and verified period.” The candidate project and ordinary chat therefore see the same facts.

When unavailable, the context says that the assistant cannot determine the period and must not say the dataset has none. Chat can point to Data source → Show query. It must not put a tool-access limitation into the title, notes, description or alt text. This instruction improves behavior. Do not claim a deterministic block for every negative claim.

On the plan card and Data source, show period, retrieval time, source and current measure above the query disclosure. Say “Not available from this query” when a fact is missing.

#### E2 · a heading is evidence for its meaning only

Extend `FigureSource` with allowed period references. Build them from verified source facts and from all-digit headings that are mapped to a value, start or end role in the current chart. Include a year-named input of a successful comparison in the same reply, so “from 2023 to 2024” can be supported after E3.

Use these rules to recognize a period reference.

- Accept four digits from 1900 to 2100 with no comma, decimal, sign, percent or currency.
- Accept them when the whole label is the year, in a parenthesized or comma-separated year position, or after “in,” “for,” “during” or “since.”
- Accept “from 2023 to 2024,” “2023 to 2024,” “2023–2024” and “2023-2024” only when both references are available.
- Accept a year after a capitalized month, such as “April 2020.”
- For an axis title or table heading, also accept an exact match to its mapped heading.

Remove only the accepted occurrence before the ordinary figure check. Exclude period-only fields, date components and their summaries from measurement evidence. In long form a year cell equal to 2024 still cannot support “sold 2024 units.” Require a matching sales value. Check the proposed mapping for a candidate or batch, so a mapping change cannot borrow the previous chart’s period.

| Text on R, with 2024 mapped | Result |
| --- | --- |
| `2024` as the axis title | Allowed |
| `QA \| Sales by region, 2024` | Allowed |
| `Sales in 2024` | Allowed |
| `2,024 sales` or `sold 2024 units` | Refused unless a value supports it |
| `Sales in 2023` | Refused unless a permitted comparison used 2023 |
| `Sales in 2022` | Refused |

“2024 sales” is ambiguous under this narrow rule. Refuse it with a suggestion to write “sales in 2024.” If tests show that authors commonly need the shorter form, consider it separately.

Pass operation name, text field and mapped role into the check. Use it for title, subtitle, axis title, suggestions, notes, table heading, description and alt text. Text edited directly by an author remains theirs and is not blocked.

When a drafting call is refused, show the author the field, attempted text, reason and suggested correction. If a later call in the reply sets the requested value, remove it. If the applied value differs, explain the substitution, for example “Axis title uses ‘Sales.’ ‘2024’ was not applied because…” Successful edits remain in the change list. [39.6](06-editing.md) owns its display.

#### E3 · deterministic comparison

Add pure `packages/core/src/assistant/compare.ts` and a read-only `compare_values` host tool. Inputs name a label field, start and end fields, measure (`absolute` or `percent`), and ranking (`largestGain`, `largestDecline` or `all`). They contain no formula or prose. For long data, start and end identify two values in one time field and a separate measure field.

For each label calculate `end - start`. For percent, divide by the baseline only when it is a finite number above zero. A zero, negative or missing baseline returns an explicit undefined reason. A negative baseline may have a mathematical ratio, but “percentage gain” is misleading there. Refuse duplicate label/time pairs instead of combining them silently.

Calculate at full numeric precision and compare raw results for ranking. Return every leader in a tie, regardless of input order. Use a relative epsilon only for floating-point noise and test it on either side. Format afterward with the column's settings. If no change is positive, say there was no gain. Distinguish an unchanged leader from an all-decline result. If every ratio is undefined, report no comparable baselines. State omitted and undefined rows.

Use R to check the calculation and displayed answer.

| Request | Result |
| --- | --- |
| Largest percentage gain | East, +50% |
| Largest absolute gain | North and East tied at +20 |
| West percentage change | Undefined because 2023 is zero |

The host formats the table and conclusion from the same result. Route structured change and ranking requests through `compare_values`, including follow-ups on the same comparison. Offer a visible “Compare values” action with editable fields to bypass model tool choice. Use activity only while a comparison is pending. Discard speculative model text from that round on success, including streamed claims before the tool call. In read-only mode finish immediately without a follow-up model call, regardless of sharing. Never label ordinary `compute_rows` output or free-form prose a verified comparison.

Only for mixed edit requests with permission, include structured results in the next tool message as evidence for drafting. With rows off, calculate locally over eligible fields and stop before sending the result. Say “Calculated in this browser. The comparison was not sent to the model.” Disclosed field summaries may already contain some numbers. If a mixed edit needs the result, offer 39.2's share action first.

Keep a local-only answer in tab memory. Persist only a “Calculated locally” marker with no values in the transcript. Exclude the result from future message reconstruction, retries and continuation, including after reload. Offer to recompute against the current chart. For shared comparisons use the member transcript and the history controls in 39.2.

The model still decides whether a question needs this tool and supplies its fields and period. It can choose the wrong comparison. The answer therefore names the measure, period and groups. Other chat prose remains model-dependent, and number membership remains only a check that a figure exists.

### Project format and operations

No project format or operation changes. Source facts are derived on demand. Comparison and evidence checks create no undo entry. A refused text edit changes nothing. Other accepted edits in the reply remain in its existing undo group.

Optional refused-edit data belongs in the member's assistant record, where the parser must check its fields and length. The project remains unchanged.

### Engine work

None.

### Interface

Read comparison answers in transcript order. Tables have row and column headings. Announce the result once after calculation. The source fact block is ordinary readable text. The query stays under its disclosure.

### Errors

Malformed comparison fields return an expected tool refusal. Missing values and zero baselines are part of a successful result. A broken preparation recipe reports its existing problem instead of using old rows. Unexpected failures use the reply's fixed error and log only the class.

### Privacy

Facts exclude SQL, parameters, arbitrary filter values and credentials. A period is still metadata sent to the model, so disclose it. A local comparison under rows off creates no provider request containing its values. Withheld columns are not valid tool fields.

## Testing

- Core, new `source-facts.test.ts` · I2, bound parameters, comments, strings, aliases, OR, NOT, joins, subqueries, set operations, conflicts, noncontiguous lists, invalid dates, exclusive ranges, missing metadata, imported query with substituted rows and mismatched fields.
- Core import and history tests · reimport, chart filter, source edit, Undo and Redo. Assert the full facts each time.
- Core, `figures.test.ts` · every row in the E2 table across all drafting operations, wide and long R, unrelated digits and formatted values.
- Core, new `compare.test.ts` · reordered R, ties, all declines, missing cells, duplicate labels, zero and negative baselines, precision and long data.
- Loop, `packages/assistant/src` · inject “West gained the most” before and after the call. Assert one host answer, no contradictory fragment, no extra model round and no local result in later messages, persistence or restored history.
- Browser · I2 title with its year, refusal and partial edit display, Undo, and an R answer that leaves project and history unchanged.
- Manual provider pass · missing-period wording, tool selection and unsupported commentary. Add cases to `packages/assistant/eval` and report results separately from deterministic tests.

## Phases

1. E1 and E2 · share verified periods and accept the right year in chart text. Touches core OpenData, context, figures and source UI.
2. E3 · calculate comparisons and show them locally. Touches core assistant, the loop and conversation.
3. Add model cases, then run E with 39.3 and 39.4 from I2 through an extended result.

## Alternatives considered

Sending raw SQL to every chat exposes more than the author needs and still asks the model to interpret it. Removing the all-digit exception in `claims` would let a heading of 2024 support any claim about 2,024 units. Checking final chat prose for known numbers would still accept “West had the largest gain, 12.”

## Risks

The narrow SQL reader will leave some valid periods unavailable. That is preferable to inventing one, and rows can still supply it. The year grammar will also refuse some natural phrases. Record those refusals during manual review before widening it.

## Open decisions

1. End read-only comparisons with the calculated answer. Offer a longer explanation as a follow-up.
2. Percentage change from a negative baseline · Proposed default is undefined, with the absolute change shown.
