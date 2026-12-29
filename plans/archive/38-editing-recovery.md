# 38 · Editing recovery and large charts

[Delivery and verification](safer-reloads.md) · 29 December 2026. [Technical RFC and reproduction steps](technical/38-editing-recovery.md) · [Original QA repairs](qa-repairs.md)

## Two independent changes

1. **Make saved numeric Bar charts responsive on reload.** A 1,200-row income chart took about 86 seconds before Refine responded on Linux. Reusing the SVG that measures labels brought that down to about five seconds in a diagnostic build. Fix this in OpenChart, verify correct widths and cleanup, then upgrade OpenStudio. Investigate keyboard drag after reload on Linux separately.
2. **Keep warning while unsaved work is still at risk.** An interrupted cell can leave its text in a notice after the input closes. A final chart save can still be pending after the library opens. A failed save can leave a project download held only in this tab. In each case a reload can discard work without warning. Canceling reload should let the author copy, download or finish saving. Stop prompting when there is nothing left to lose.

## What the evidence rules out for now

No edit observed as Saved was lost. Keep the existing save delay. The [timing experiments](technical/38-editing-recovery.md#what-does-changing-save-timing-cost) reduced risk for isolated edits but increased writes and did not address the library handoff. Reconsider [persistent recovery](technical/38-editing-recovery.md#when-would-a-second-copy-pay-for-itself) only if it recovers meaningful work beyond the simpler safeguards.

Keep both wrong-row protections. The reviewer could only trigger the wrong value with a guard removed and synthetic events. No MCP baseline failure involved an actual OpenStudio tool. Clarify the test coverage without changing the protocol.
