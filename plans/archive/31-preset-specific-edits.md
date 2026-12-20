# 31. Global and size-specific chart edits

> **PRD · Implemented · 2026-12-17**\
> [Product plan](31-preset-specific-edits.md) · [Technical RFC](technical/31-preset-specific-edits.md) · [Delivery record](deliver-social-sizes.md) · [Design board for preview and export only](../design/mocks/SocialSizes.dc.html)\
> Companion to [30 · Social sizes](30-social-sizes.md). This replaces its restrictions on Social editing, personal preset changes and project persistence. See the [editing walkthrough](../design/mocks/SocialEditing.html) for the final controls.

## Decision

**Keep one chart. Let an author change where a label or legend sits for one named size.** Data, words, colors and theme stay shared. Start Social in **This size**. Offer **Global** beside it so the author can change the shared chart without losing the frame they are checking. Each size inherits every setting until the author changes that setting there.

An editor gets a new number ten minutes before publication. They should be able to correct it once, move the “Peak” label clear of a line on Instagram portrait, and download portrait and LinkedIn landscape together. Tomorrow a colleague should see exactly which layout choices were deliberate.

### Why it matters

The [rendering trials](technical/30-social-sizes.md#layout-and-raster-experiment) required different layout widths, type sizes and margins for different outputs. Two versions can both contain the right data and still need different label placement. The current [board](../design/mocks/SocialSizes.dc.html#compare) tests the stills. It cannot tell us whether authors will predict which chart a drag changes. That is the first usability question to test.

### What other tools teach us

| Product | Documented behavior | Decision for OpenStudio |
| --- | --- | --- |
| Datawrapper | [Text annotations](https://www.datawrapper.de/docs/how-to-create-text-annotations) have responsive anchors, mobile keys and device visibility. [Reuters Graphics](https://reuters-graphics.github.io/newsroom-datawrapper-guide/next-steps/mobile-annotations/) describes making two versions to reposition or rewrite a label. [Print presets](https://www.datawrapper.de/print-export) reuse output settings. | Separate reusable output settings from this chart’s exceptions. Keep a single text correction sufficient when only the position differs. |
| Flourish | [Preview tools](https://helpcenter.flourish.studio/hc/en-us/articles/8761567966351-How-to-create-mobile-friendly-visualizations) offer custom widths and some templates expose mobile and desktop aspect ratios. [Annotation settings](https://helpcenter.flourish.studio/hc/en-us/articles/8827970654351-How-to-add-annotations-to-your-visualization) include device visibility and a mobile popup. | Give individual fields a deliberate scope. A device preview alone should never make an edit local. |
| Observable | [Framework’s resize helper](https://observablehq.github.io/framework/javascript) passes container dimensions to a render function. [Plot](https://observablehq.github.io/plot/features/plots) accepts dimensions and margins as options. | Derive a complete visual from common data and target dimensions. This is a code-based precedent for rendering. |
| Webflow | [Style labels](https://university.webflow.com/videos/style-labels-in-the-designer) distinguish values inherited at a breakpoint from values edited there and let authors reset one property. | Show the source in words and offer a one-click reset. Treat each named social size as an independent child of Global. |

These sources establish conventions for responsive defaults, focused exceptions and resets. They do not establish a common social-preset editing or batch export workflow across the three chart products. Our proposed scope switch needs its own usability check.

### Why show an explicit scope

An editor correcting a word should only need to type it once. An editor moving a label should know which file will change before touching the canvas. Two designs are worth testing.

| Approach | Advantage | Risk |
| --- | --- | --- |
| Choose Global or This size above the inspector | The author can change a default or an exception while judging the same frame. Every drag has a visible destination. | The author may forget Global is active or mistake the shared working view for the export. Keep the scope visible and return to This size on preset changes. |
| Choose scope at each field | Authors can change shared wording and a local position without switching modes. | A canvas drag has no field in view. A hidden scope could move the label in every export. |

Start with the first design. Test the second if authors repeatedly change scope just to edit text or miss the working-view message. Do not ask for a scope after each drag.

## The editing contract

**Global** means the shared chart and the default for every size. **This size** means this chart’s selected named preset. Instagram square and a newsletter square may both be 1080 × 1080 and differ. A 4:5 crop on another chart starts with that chart’s own defaults. There is no inheritance between presets, even when they share a platform, ratio or dimensions.

| Setting or action | Global | This size |
| --- | --- | --- |
| Data, transforms, chart type, encodings, axes and units | One source of truth | View only, go to the existing shared editor to change |
| Theme, palette, fonts, headline, source, alt text and annotation wording | Applies everywhere | Show “Global” and an explicit “Edit globally” action |
| Add or remove a note, change its data point, connector, visibility or style | Changes the shared note | Same global action. Dragging a label cannot change the point it describes. |
| Existing text note’s label position | Default for sizes that inherit it | Move this label only. Leave the anchor and all other notes alone. |
| Chart legend position | Default placement | Choose a placement for this size where the chart supports it. Legend content and visibility stay global. |
| Frame dimensions and placement margins | Defined by the selected preset | New size creates a different frame. No stretching the saved layout. |
| Device preview width, zoom, active size, selected note and checked files | Session controls | No chart edit, history entry or change to another author’s selection |

Keep the existing chart height control in Devices. A social frame supplies its own fixed bounds. Defer per-size headlines, line breaks, annotation visibility, type size, crop, axis density, map views and arbitrary spec edits. A new local field needs a real publishing example, deterministic inheritance, a reset and a proof it works at export.

## Visualize

1. **Enter a size.** In Devices the inspector edits Global as today. In Social keep the named picker, dimensions and Fit. Put the two-way **Edit scope** control at the top of the inspector, with “This size · Instagram portrait” visible by the canvas even if the inspector closes. Default to This size on entry, when switching presets and on return from Publish. Changing inspector tabs keeps the current scope. Never carry an armed Global edit into a new preset.
2. **Move a label.** In Annotate select “Peak”. “Position · From Global” identifies its source. Drag the text or use keyboard nudges. Show the change in the actual portrait layout while moving. Releasing commits one edit. Escape cancels. The field now says “This size” beside **Use global position**. The picker shows “1 adjustment”. In Refine, moving the legend to Bottom adds a second adjustment. Count changed properties, regardless of how many times each moved.
3. **Change a shared setting.** In This size, common controls show their value and a single **Edit globally** action per section. It switches scope and focuses the requested field without changing it. In Global, show “Editing the shared chart. 2 adjustments are hidden for Instagram portrait.” The canvas shows the shared layout inside the same frame. A default placement with exceptions names the affected sizes, e.g. “Instagram portrait keeps its own position.” A theme change reaches those sizes too. **This size** restores the final composition. This avoids drags that appear to have no effect behind a local position.
4. **Recover or compare.** Open **2 adjustments** for a list such as “Peak · Position” and “Legend · Position”. Each row focuses the field and has **Use global position**. Reset removes just that exception and follows future edits. **Reset this size** confirms the name and count and clears the whole list in one undoable step. Choosing Auto for a legend asks the engine to place it automatically for that size. Use global follows the shared choice, even if it later becomes Right.
5. **Return to the proof.** Global shows a working view. **Preview export** and Publish always show the final size with adjustments applied. A pending drag must finish or cancel before leaving. An inspector error keeps focus in the field. An incomplete draft must never land in the next size.

Keep unavailable local controls understandable through visible descriptions and keyboard access. Read changes in scope, target and adjustment count to assistive technology. Use the same wording at narrow widths. A hidden inspector must leave scope apparent. An unsupported adjustment gives a reason and an available next step. Never make a global edit as a fallback.

## What should happen after an edit

Assume “Peak” starts automatically positioned and the shared legend starts on the right.

| Action | Instagram portrait | LinkedIn landscape | Devices and embed |
| --- | --- | --- | --- |
| Move Peak up in portrait | Local position | Automatic | Automatic |
| Move only LinkedIn’s legend to Bottom | Right | Bottom | Right |
| Change the global theme and correct “Peak” to “June peak” | New theme and words, local position | New theme and words, bottom legend | New theme and words |
| Move the global label left and set the global legend to Top | Local position, top legend | Left, bottom legend | Left, top legend |
| Use global position on the portrait note | Left, top legend | Left, bottom legend | Left, top legend |

- **Undo and redo** follow one chronological chart history. The label names the affected preset or Global. If the affected size is offscreen, announce the result and offer View. Keep the current focus and export selection where those targets still exist. Switching sizes is free.
- **Change the data or theme.** Preserve each deliberate offset relative to the engine’s new placement. The actual pixels may move as text wraps or scales change. Refresh the proof. If the note can no longer be placed, name the note and size and offer review. Never move it to a nearby data point.
- **Remove a note globally.** Show the number of saved placements that will go with it. Delete the placements with the note. Undo restores everything together. A structural change that discards adjustments must disclose the loss before commit. A temporarily hidden legend keeps its placement for when it returns. A responsive chart that supplies a separate set of notes at this width cannot safely use the shared note positions. Explain the conflict and let the editor review or reset each affected adjustment.
- **Save and reopen.** A personal size is reusable in this browser. Its first adjustment saves its name, frame and adjustments with the chart. Tell the author “This size name will travel with the chart.” A colleague opening the project elsewhere can preview, edit and export it without adding it to their own list. Duplicating the chart copies its adjustments independently.
- **Manage sizes.** Rename changes the personal list. An adjusted chart retains its saved name for handoff. Resizing creates a new preset with a new identity and no adjustments. Removing a personal entry leaves adjusted projects intact. Show “Saved with chart” for a size available only there. Resetting its final adjustment warns that it will disappear and offers **Save to my sizes** first. Undo brings it back.

## Publish

Keep [30’s checklist and file contract](30-social-sizes.md#walkthrough). Show **Global**, **2 adjustments** or **Needs review** with a reason on each row, separately from its checkbox and preview action. **Edit layout** returns to that size in Visualize with This size selected. Preserve all checks, including an empty selection, and return to the same row. A size can have adjustments without being checked.

Every file uses the latest shared chart plus that row’s adjustments, even when another preset was last edited in Global. Recheck all chosen frames before download. A missing adjusted note, clipping beyond the frame or an unresolved preset stops that batch. Name the failed size and offer Edit layout, retry or uncheck. Keep a manual visual check for collisions that the engine cannot detect. A failed unchecked size cannot block the rest. Ordinary Single image, embed, data and device previews use the shared chart.

## Release criteria and decisions

- In a moderated five-person test, ask which versions will change **before** moving a label and before correcting its text. At least four should predict both, make both edits, reset one property and identify the two exported layouts unaided. Any silent cross-size write blocks release.
- Have a second editor open the saved chart in a fresh browser, find the custom size and reproduce the approved ZIP. Test two equal-size presets, a changed theme, an interrupted drag and an out-of-view undo. Require exact named pixel dimensions and matching note and legend placement on every proof and file.
- **The first release** includes chart text label offsets and legend placement. Maps keep the preview and export flow in 30. Tables keep their existing image path. Filtered years and timed playback can be proofed under 30’s rules. Return to the full chart to make placement edits.
- **Decisions for sign-off.** Do the two placement controls cover the first newsroom workflow? Is showing the shared layout in Global clearer than keeping exceptions visible? Should a saved custom size retain its original name? Test the proposed defaults before expanding scope. The [working editor walkthrough](../design/mocks/SocialEditing.html) covers these interactions. A moderated usability study remains open.

The [RFC](technical/31-preset-specific-edits.md) specifies the saved data, validation, rendering and compatibility requirements. The [delivery record](deliver-social-sizes.md) covers the implementation decisions.
