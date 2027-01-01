# Sparks visual design

## Creative direction
A wartime communications bunker, with a nondescript uniformed radio operator viewed from behind, a cigarette in an ashtray, and a small bottom-right inset showing a close-up of the operator's hand tapping a Morse key. White cinematic captions reveal completed letters as the message is transmitted.

## Requirements
- Build the room, operator and key imagery independently. Keep the controls interactive.
- The Simple GUI (#5) is the composition workspace; **Send it, Sparks!** transfers the prepared message into the cinematic view. The bunker is a playback-focused experience, not another decision tree or three-mode editor.
- The inset animation and captions follow the actual standards-compliant message timing. Provide explicit Play, Replay, Stop, speed controls and sharing (#1), with a return to Simple GUI that preserves the message. No autoplay.
- Offer War Bunker and Simple GUI as two distinct presentation choices, with shared underlying message data.

## Visual specification
- Photorealistic room, operator and hand, radio/straight key, ashtray, cigarette and surfaces; realistic materials, lighting, cast/contact shadows and anatomy. A lit cigarette emits delicate, pale wisps of smoke rather than an opaque plume.
- Seat the operator and chair closer to the center of the workstation; reduce unnecessary empty desk space to the operator's right and the gap to the drawer unit while preserving comfortable reach and a believable pose.
- Present several historically documented, contemporaneous radio/telegraph-key model pairs as visual options. For each, identify model, era, period-appropriate use and why the pair is compatible as an actual communications setup. Avoid anachronistic mixes and verify reference provenance. Choose original render geometry based on physical characteristics, not copied imagery.
- Maintain a coherent 3D room and spatial continuity between the room and operator/key views. Explore camera choices from behind the operator, including a centered rear view, close-up, zoom, and user-controlled orbit if feasible. The existing camera angle is a candidate, not a required trajectory. Assess the tradeoffs between fixed/prerendered views and an interactive 3D camera (including feasible angle limits, browser performance, and mobile support). Keep a continuously visible, independently framed picture-in-picture of the Morse-key hand throughout playback, even when the main room camera moves or zooms. Its matched up/down states share one fixed inset camera. This preserves a clear view of tapping without constraining the main camera. Render captions in a separate screen-space layer from the room/camera; playback and captions follow the same Morse timeline independently of camera motion, so moving or zooming the view does not regenerate or reset captions.
- Provide the equipment-pair options and updated room/key stills for review before choosing the final combination.

## Investigation subtasks
- [ ] #8 — Research historically matched radio and Morse-key model pairs.
- [ ] #9 — Evaluate an interactive 3D camera and independent playback/caption layers.
- [ ] #10 — Develop and review photorealistic Sparks room and hand visuals, including documented visual references.

## Selected equipment
The selected visual combination is the U.S. Signal Corps **SCR-284-A (BC-654-A receiver-transmitter) and J-48-A straight telegraph key**, early-to-mid 1940s. This is a documented period pairing. Use the [radio photograph](https://www.ima-usa.com/products/original-u-s-wwii-scr-284-signal-corps-radio-set-by-crosley?variant=40064071467077) and [key photographs](https://www.morsekey.net/j48a.html) for appearance; [museum radio record](https://rkk-museum.ru/vitr_all/exhibits/210_e.shtml) and [museum key record](https://www.rkk-museum.ru/vitr_all/exhibits/529_e.shtml) support historical identification. Model original geometry and maintain the chosen room/hand perspective.

## Acceptance
- Review original visual stills before polishing; verify coherent bunker environment and a legible close-up.
- Test synchronized tapping and captions, stop/replay, view switching, keyboard/touch and responsive behavior.

Reference photo collection: [Sparks equipment photograph index](references/sparks-equipment.md) (#12).
