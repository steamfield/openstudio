# 30. Social sizes for Visualize and Publish

> **Status** · Implemented, 2026-12-17 · Codex\
> [Product plan](30-social-sizes.md) · [Technical RFC](technical/30-social-sizes.md) · [Delivery record](deliver-social-sizes.md) · [Interactive design board](../design/mocks/SocialSizes.dc.html)\
> Builds on [11 · Image export](../11-export-and-embed-bundle.md) and [Canvas size](sprint-chart-size/README.md).

> **Editing extension** · [PRD 31](31-preset-specific-edits.md) and [RFC 31](technical/31-preset-specific-edits.md) introduce Global and This size editing. Their rules replace the preview-only Visualize flow, in-place preset resizing and the exclusion of saved adjustments below. This board still shows the original preview and export flow.

A graphics editor needs a portrait for Instagram, a landscape for LinkedIn and a personal preset for a newsletter. They should be able to check the headline and source at each size, correct the chart once and hand a colleague a ZIP whose filenames tell them where each image goes.

**Add Devices and Social to the existing canvas toolbar.** Social shows one exact still at a time. Publish opens Image with that size checked. The author can check more sizes and download one PNG or a ZIP. A custom size saved here is available on the next chart in this browser.

## Why this belongs in both steps

Today Phone, Tablet and Desktop set a width of 320, 768 or 1280 px. Height is a separate saved edit. Publish already has Social card and Square, but choosing one applies only its width to the canvas. The actual image uses a fixed box and defaults to 2×. An editor has to know that a 1080 square can produce 2160 pixels, check the file after downloading it, then rename it before repeating the process. [The RFC traces these paths](technical/30-social-sizes.md#current-state).

I checked both exports in the Chromium build at `8563035a` with the starter Amazon chart. Square showed a 1080 × 541 paper and downloaded a 2160 × 2160 PNG. Social card showed a 1200 × 541 paper and downloaded 2400 × 1260. Both requested `amazon-pulls-away-from-its-peers.png`. These are unscaled paper measurements and actual PNG header dimensions.

The request and those observations are the evidence. We have no usage data showing which placements matter most. Start with the four requested platforms. The highest-risk assumption is that a desk can use one design across a wide and a tall layout. A chart with many labels might need different typography or even different wording. Make that visible before the handoff.

| Pattern | Decision for OpenStudio |
| --- | --- |
| [Datawrapper separates plot sizing from export dimensions](https://www.datawrapper.de/academy/how-to-change-the-size-of-your-visualizations). | Keep the authored height safe. Show the complete final frame including title, notes and source. |
| [Adobe Express groups social aspect ratios with custom pixel sizes](https://helpx.adobe.com/express/web/image-creation-and-editing/edit-images/resize-image.html). | Put platform names in the picker and offer New size beside it. Redraw from data so the labels can reflow. |
| [Sketch offers export presets and filename suffixes](https://www.sketch.com/docs/designing/importing-and-exporting/). | Give the recipient platform and pixels in each name automatically. Keep the full list visible before download. |

## Walkthrough

1. **Find a size.** Start in Devices with the existing width choices, pixel input, Height and handles. Choose Social. The same space now holds a named picker, exact pixels, ratio and New size. Start on Instagram portrait, then remember the last preview while this chart stays open. Fit the entire image. Zoom to 100% to inspect small type. There is no per-size chart copy.
2. **Check the image.** The canvas shows the title, notes and source on the theme background. While an edit renders, the previous still stays visible with “Updating preview…” and download pauses. The inspector still edits the common chart and refreshes the still. Switch to Devices for direct manipulation, animation or annotation placement. Restore its width and zoom. Previewing, saving a preset and checking files leave history, autosave and embed sizing alone.
3. **Save a personal preset.** Choose New size, enter “Weekend newsletter”, 1600 and 900. The ratio reads 16:9. Save size previews it. Preview a custom entry in either step to see Edit size in the toolbar, including a confirmed Delete size. Built-ins are fixed. Start from their dimensions with New size. Cancel or Escape discards the draft.
4. **Choose files.** Open Publish from Social. Reveal Image → Social sizes and check the current target on first use. The same flow starts directly in Publish via Image → Social sizes. Each checkbox includes one file. Preview changes the canvas alone. “In view” and the panel fill identify the current row even if unchecked. Show “The size in view is unchecked.” when applicable. Keep the checklist when visiting other steps, including an explicitly empty list. A *new* size made in Publish joins the list checked if room remains. Changing the active preset later in Visualize never silently replaces an existing list.
5. **Hand off.** Show the file count, format, archive or image name and download action together. One checked row gives Download PNG. Two through eight give Download ZIP. For example, `city-rents--social.zip` contains exactly these files when those rows are checked.

```text
city-rents--instagram-portrait--1080x1350.png
city-rents--linkedin-landscape--1200x628.png
city-rents--weekend-newsletter--1600x900.png
```

**Publish has one mode shared with the toolbar.** Single image restores Devices and the ordinary image controls, including Social card (1200 × 630), Square, custom width, format, scale, background and chart only. Social sizes restores Social. Keep the two sets of settings separate. Embed and Reader data keep operating on the ordinary document. Label Checks with the device width it reviewed. In Social, Download PNG or Download ZIP takes the primary action from Download embed. Existing higher-priority recovery actions still win.

## Starting sizes

These are suggested canvases for still images. The sources include ad placements. They establish useful shapes, without promising that every feed, thumbnail or upload will preserve the whole picture. An author can use New size for a different placement.

| Picker label | Final PNG pixels | Ratio | Basis |
| --- | ---: | ---: | --- |
| Instagram portrait | 1080 × 1350 | 4:5 | [Buffer’s feed guidance](https://buffer.com/resources/instagram-grid/) |
| Instagram square | 1080 × 1080 | 1:1 | [Square format](https://buffer.com/resources/instagram-grid/) and the existing Square preset |
| Instagram story | 1080 × 1920 | 9:16 | [Vertical story dimensions](https://buffer.com/resources/instagram-stories-guide/) |
| LinkedIn landscape | 1200 × 628 | ≈1.91:1 | [LinkedIn single image](https://business.linkedin.com/advertise/ads/sponsored-content/single-image-ads/specs.html) |
| Reddit landscape | 1440 × 1080 | 4:3 | [Reddit image placements](https://business.reddithelp.com/s/article/image-ad-specifications) |
| TikTok vertical | 720 × 1280 | 9:16 | [TikTok carousel still](https://ads.tiktok.com/resources/help/article/specifications-for-carousel-ads) |

Show width first. Exact pixels win over any rounded ratio. Keep two entries even when they share pixels or a ratio. A recipient may need both names. Recheck links and dimensions before release and when a platform changes its guidance.

## Readability at phone width

The final pixels describe the file. The renderer can arrange text on a smaller layout and draw it at higher density. [Compare the real PNGs](../design/mocks/SocialSizes.dc.html#compare) at the same display width. At 390 px across, a 12 px tick from a 1080 px layout reads at 4.3 px. Drawing a 432 px layout at 2.5× makes it 10.8 px. Both downloads are 1080 × 1350. The author chooses only the target. No multiplier appears in Social.

Story and TikTok reserve background space around the chart for app controls. Show “Includes space for app controls. Check placement before posting.” These margins are estimates. Preview representative posts on actual devices before releasing them. A plain custom 9:16 frame uses all available space.

Use the final still to judge a long headline and dense labels. An exact file with a missing source is a failed export. Stop and name the affected size if the engine omits authored title, subtitle, credit or footer content. Warn about small text separately so the author can inspect the frame, simplify the chart or uncheck the target.

## Scope and difficult cases

| Situation | What the author sees and can do |
| --- | --- |
| Missing name, duplicate, invalid number | Keep the dialog open and focus the field. Use 1–48 characters after trimming and collapsing whitespace, unique ignoring case including built-ins. Require whole pixels from 320 through 2400 per side. Show the reduced ratio as they type. |
| Browser storage fails | “Changes last until you reload.” Keep working in memory. Explain that names are local to this browser and site, shared across charts and accounts there. Changing ports or browsers opens a separate list. Clearing site data removes it. |
| Preset edited or deleted | Rename or resize updates that ID everywhere, including checked rows. Confirm deletion, remove its check and preview the first remaining checked size, otherwise Instagram portrait. Never auto-check a replacement. |
| No files or more than eight checked | Disable download and show “Choose at least one size.” or “Choose up to 8 sizes.” Unchecking always works. Eight is a proposed browser memory limit. |
| Table, empty chart, stale data, missing boundaries | Tables keep their full-height image path. Disable Social with “Tables grow with their rows. Choose a width in Devices.” Use the existing data, recipe or map recovery action for other blockers. |
| Preview year or timed sequence | Follow the existing image source. Show the selected year for ordinary charts. A timed chart shows “Image uses the full base chart.” |
| Target fails or has the wrong dimensions | Name it, explain the failure and keep the selection. Offer retry or uncheck. Discard the incomplete archive. Exact dimensions alone cannot guarantee legibility. |
| Work in progress | Announce “Rendering 2 of 3 · LinkedIn landscape”, then “Making ZIP…”. Cancel discards the job. Leaving the chart cancels it too. After handoff say “Download started.” |

**First release** covers charts and maps, local named presets and exact PNG stills with a theme background and the chart’s title and credits. No posting, platform authentication, video, safe-zone overlays, per-size typography controls, per-size edits, team sync, saved batches or additional ZIP formats. Existing single-image and embed paths remain available. UI-only preferences require no project migration.

## Decisions after [review](technical/30-social-sizes.md#review-record)

Keep personal sizes in the browser in all modes. A shared theme belongs to a workspace, while a saved size here belongs to the browser profile. Nothing private should go in the name. Revisit shared storage if desks need centrally managed lists. Start each new chart’s checklist with its own active size. Automatically carrying an old list into a new chart could silently add files to a single-image handoff. Ask repeat users about explicit reuse in the walkthrough.

## Success and handoff

- In a five-person newsroom walkthrough, at least four can find Social, preview a portrait, export that plus a landscape and identify both files unaided in two minutes. Ask them which files will download after previewing an unchecked row.
- At least four can save a personal preset and find it on a second chart after a reload without retyping. Ask where they expect the name to be stored before showing them the dialog.
- Every accepted file must decode to its named dimensions. Compare preview and output at full size on a dense chart, a map and a long headline. A reviewer should catch an unreadable version before download. If the same design repeatedly fails, revisit per-size typography before expanding the catalog.
- The [board](../design/mocks/SocialSizes.dc.html) tests discovery, the picker, validation, persistence and the checklist. “Example ZIP” loads a three-file case. “Phone check” shows two real chart exports and a map. “Failed export” shows a retry. The six starter sizes and 1600 × 900 newsletter use the renderer. Other custom sizes demonstrate the frame using a fitted sample. The download action shows a simulated file list. The [RFC](technical/30-social-sizes.md) specifies the real render and download checks. Validate resource limits on supported browsers before fixing them in release copy.
