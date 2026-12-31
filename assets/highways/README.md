# Highway design notebook

Start a new interchange by choosing a traffic pattern. Reuse the road cross section, then draw the movements that connect it. These are Minecraft build conventions from three delivered projects. Dimensions are in blocks.

| Reference | Use it for | X × Y × Z | Occupied blocks | Sections |
|---|---|---|---:|---:|
| [Dreieck Inntal](Inntal/highway/Inntal.vgs) · [plan](Inntal/plan.png) | Three arms, a loop and a short twin-deck crossing | 548 × 14 × 432 | 127,227 | 8 |
| [Kreuz München-Ost](MuenchenOst/highway/MuenchenOst.vgs) · [plan](MuenchenOst/plan.png) | Four loops, four direct ramps and collectors | 481 × 14 × 481 | 201,298 | 6 |
| [DiamondFlex](DiamondFlex/highway/DiamondFlex.vgs) · [plan](DiamondFlex/plan.png) · [docs](DiamondFlex/README.md) | Straight urban diamond interchange (Tight Urban / diagonal Sloped Embankment, Straight / Charlottenplatz rounded bridge, trench Heavymatics) | 587 × 19 × 385 | 124,209 | HDA |
| [Dallas High Five](HighFive/highway/HighFive.vgs) · [plan](HighFive/plan.png) | Directional flyovers at five road elevations | 597 × 44 × 597 | 230,222 | 8 |

For procedural revisions, follow the [agent workflow and regression matrix](AGENT-WORKFLOW.md). The [Gemini implementation prompt](GEMINI.md) covers editor validation, preview performance, thumbnails and component tools. See [workflow and engine improvements](WORKFLOW-IMPROVEMENTS.md) for authoring tooling recommendations.

## Decide before drawing

- Sketch the four edges of the site and mark the position, direction and elevation of each connection. Keep the two mainlines straight and align them with X and Z by default. Put the crossing at the common origin.
- Start with two through lanes per direction and one lane per ramp. Give closely spaced loop exits and entrances a collector like München-Ost. List every legal movement and trace it from the correct side of the road before building decks.
- Use the reference for the topology. Keep the approach stubs short enough to move the asset. Leave local streets, nearby exits, buildings, trees and signs to separate passes unless requested.
- Choose which road goes above the other. Budget room for the bank toes, the road climb, a level bridge seat and the merge before committing to a footprint.

## Build in this order

1. **Roads.** Sweep one cross section along each centerline. Use the same station for pavement, shoulders, stripes and curbs. Sample densely enough that the centerline is continuous after rounding. Keep the lane widths from the chosen kit when shrinking the layout.
2. **Junctions.** Combine pavement at matching heights before tracing its boundary. End interior rails at the split, join the two sides at the nose and taper one stripe into the divider. Painting two overlapping edge stripes produced white patches at Inntal. Reserve the median and explicitly fill it at the adjacent curb height. An empty reservation once left a visible slit along the entire approach.
3. **Grades.** Separate the longitudinal road grade from the transverse bank slope. Inntal rises one block per 8 or 12 along the approaches. Each exposed dirt step rises one per one horizontally, including below the bridge. Shortening its deck from 99 to 69 freed 15 blocks per end for climbing. Check the nearest ramp before extending that climb.
4. **Earthworks.** Reserve the lower road and verge first. Grow the slopes from the finished upper verge. Keep a dirt skin and stone-brick backing with a hollow interior. The backing maintains the shell if dirt disappears. Remove temporary fill, internal shafts and orphan pads. A fresh placement preserves the cavities. Pasting only solid blocks over an old bank leaves the old fill in place.
5. **Bridges.** Center each H frame on the actual deck edges, including half-block centers. Inntal uses X ±6.5. Mirror the feet and check the median and outer shoulders independently. Use full blocks at every bearing. A top stair used as decorative trim can leave a notch over a pier. Seat both deck ends directly on the last bank step, across the full width. Inspect underneath from road level.
6. **Rails.** Track neighbors in X, Y and Z. An overpass and a lower road can share X/Z without sharing a wall. Connect diagonal steps with face-adjacent blocks. Space single posts by distance along the fence. Using X + Z for spacing generated long solid bands on diagonal curves. Check for unpaired rail ends away from the external connections.
7. **Lighting.** Place regular torches along shoulders, then check slopes, deck undersides, post tops and cavity floors. Flood from each source through adjacent air and fill remaining dark positions. The supplied model treats occupied blocks as opaque and assumes a flat base. Recheck in the destination world after changing terrain or materials.

## Release gate

- [ ] Trace every through lane, collector and ramp. Check for abrupt vertical jumps, obstructions and unwanted edge stripes through a merge. Use seven clear blocks above traffic as the initial target.
- [ ] Inspect a top view, the tightest inside curve, both directions under each bridge, the pier caps and an underside view of the hollow banks.
- [ ] Check the six bounding coordinates including negative offsets. The tested Workbench rejects a schematic volume above 16,000,000 cells, including air. Dallas at 669 × 44 × 669 compiled but failed to load. Shortening the stubs to 597 × 44 × 597 left the stack intact. Recheck the limit when changing versions.
- [ ] Export the full build and disjoint sections at the same origin. Verify the union, block states and counts. Keep stable library IDs when updating a placement and back up the old files first.
- [ ] Open a separate viewer project, wait for the assembly cache to finish and compare it with the export, including air. A successful script evaluation alone missed the Dallas size failure.

## Use and rebuild

Open a linked full .vgs in the Vitruvius Assembly Workbench. The fixed layouts expose pavement and marking materials. Edit their Python generators for a different alignment. For a route you can draw directly, start with the [alignment HDA](Inntal/highway/highway_alignment_hda.vgs). The [road kit](Inntal/highway/) also contains roadway, ramp, bridge, overfly, trench and tunnel HDAs.

Files with a section suffix share the full design's local coordinates. Place either the complete asset or its sections together using the same origin. Centering each section independently breaks alignment.

Run from the repository root with Python 3.10+ and NumPy and Pillow installed. These commands regenerate the .vgs files and plans in place. The Inntal check also regenerates the seven road HDAs. No Minecraft profile is required for these checks.

~~~sh
python assets/highways/Inntal/tools-dev/check.py
python assets/highways/MuenchenOst/tools-dev/kreuz.py
python assets/highways/MuenchenOst/tools-dev/test.py
python assets/highways/HighFive/tools-dev/dallas.py
python assets/highways/HighFive/tools-dev/test.py
~~~

The generators check lighting and route samples. The section tests compare exported geometry. The viewer and visual checks above are separate. If the design changes, update the expected geometry checks, the catalog and this table together.
