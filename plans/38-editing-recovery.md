# 38 · Editing recovery and large charts

Draft for review, 29 December 2026. [Technical RFC and reproduction steps](technical/38-editing-recovery.md) · [Original QA repairs](archive/qa-repairs.md)

An author should be able to recover an interrupted edit without replacing someone else's work. An author who deliberately chooses Bar for a large table should still be able to interact with the editor.

Before building anything, measure how often the reported failure can be triggered, what the author stands to lose, and which workaround already works. Start with the smallest intervention that addresses a reproduced problem. An isolated fix that reuses an existing path can earn its place with a concrete reproduction, a regression check and evidence that its ongoing cost is low. A new copy of user data needs a stronger case.

- For rejected cell text, test whether a warning survives a reload and whether a warning before leaving would be enough.
- For a committed change, distinguish losing an acknowledged save from leaving during an outage or a pending save. The [first-edit experiment](technical/38-editing-recovery.md#what-does-changing-save-timing-cost) preserved six isolated edits with one extra write per rapid burst, using the existing writer. Require evidence of additional recovery value before keeping a second copy.
- For a slow chart, measure the real editor with numeric labels as well as the rendering engine. Preserve typography and keyboard ordering.
- For the grid timing question and MCP results, establish whether any user operation actually fails. Scope changes to demonstrated failures.

This proposal leaves the assistant, publishing, the saved chart format and the default chart suggestion alone. The earlier three-to-five-day estimate is withdrawn. The [decision criteria](technical/38-editing-recovery.md#when-would-a-second-copy-pay-for-itself) require separate evidence for each deployment before estimating a recovery feature.
