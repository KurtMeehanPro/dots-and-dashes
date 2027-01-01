# Simple GUI visual design

## Goal
Establish and document the visual design of the Simple GUI, a subtask of #5 and companion to the decision-tree implementation in #3.

## Deliverables
- A Markdown visual design specification in the repository.
- Seven named visual acceptance stills: full tree, three category-highlight states, and three compact category endpoints.
- A short motion preview showing all 12 directed transitions between the four views.

## Design rules
- Balanced margins and uncluttered layout: title and four category filters inside the visual panel; one Press key; align the editable message field and read-only Morse field, with equal-width Clear and Copy controls alongside. Center a consistent playback/action row in this order: Play, Stop, Speed dropdown, Mute, Spacebar (Simple GUI only), Share Link, Send it, Sparks!; Play and Send it, Sparks! bookend the row. Match control sizes, height and spacing, use color selectively, and wrap responsively on small screens. Keep standards notes in the README rather than on the canvas.
- Full view: upward-growing decision tree with a level red top row. Every visible path must retain the exact ITU-R M.1677-1 dot/dash sequence. No hollow connector shapes.
- Highlight states: distinguish the selected category clearly. Keep the panel background steady and illuminate only the incoming category; evaluate timing and synchronization with click feedback so selection reads continuously. Preserve the approved geometric morph and compact endpoints; compare highlight treatments in actual motion before locking the visual effect. A faster highlight/transition is an option to test, not a fixed requirement.
- Compact layouts: clean, spacious straight segments and intentional right-angle branches; avoid needless bends, overlaps, or reserved space for other categories.
  - Letters: preserve vertical spacing; allow sufficient horizontal space for straight U–F–É and R–L chains and readable fork geometry.
  - Figures: mirrored vertical dot/dash rails ending in 5 and 0, horizontal inward branches, and tightly spaced marks.
  - Punctuation/signs: broad horizontal layout with uninterrupted vertical Error spine, clean branches, and a level red top row.
- **All layouts:** place marks at the midpoint of their visible connecting segment, evenly spaced along straight runs. Provide distinct clearance on each side of each dot and especially each dash so marks do not visually merge with connectors. Across parallel, repeated branch runs (especially figures), use a consistent alignment grid: corresponding marks share columns, repeated marks remain evenly separated, and the first/last marks retain clear space from bends and labels. Preserve this visual rhythm rather than independently redistributing each row.
- Smooth, continuous highlight-to-compact morph in no more than two seconds; compact category switches morph directly to the selected endpoint without detouring through the full overview. Preserve All-to-category and category-to-All routes, and cover all 12 directed routes (six unique pairs). Reuse reversible geometric interpolation where suitable; synchronize incoming-category highlights and test interrupted transitions. Reduced motion reaches the same final state immediately.

## Acceptance
- The specification and seven stills clearly demonstrate the rules on desktop; check text, branches, marks and controls at mobile widths as well.
- Validate every code path, visual mark spacing, no overlaps, and responsive behavior without changing Morse semantics.
- Review the motion preview and iterate on visual design before final implementation acceptance.

## Approved reference
The seven reference stills constitute the approved tree geometry baseline. Preserve identical graph semantics, mark placement, and fluid geometric morph. Refine the controls and animated highlight treatment independently per the updated spec.
