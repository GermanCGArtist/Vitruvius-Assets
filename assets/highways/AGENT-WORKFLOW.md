# From a road reference to an editable Vitruvius asset

Use the [highway notebook](README.md) for cross sections and build details. Use this runbook to direct an agent through a new interchange or a revision. The [Gemini engineering brief](GEMINI.md) covers changes to Vitruvius itself.

## What changed our approach

| What we saw | Decision for the next build |
|---|---|
| A plausible cloverleaf had a collector that went nowhere. | Trace every lane from an entry to an exit before adding barriers. Two lanes approaching a fork must each have a destination. |
| A width change broke saved curves. | Store control points in a documented reference frame. Apply lane widening once when emitting blocks. Test existing instances as well as a fresh asset. |
| Moving a loop put its end on the descending bridge approach. | Reserve a level landing long enough for the entire allowed range. Share endpoint height and tangent between the two connecting strips. |
| A CLI evaluation reported blocks while Minecraft refused placement. | Treat diagnostics, geometry checks and actual scene placement as three independent gates. |
| The median acquired two continuous rows of torches. | Space fixtures by distance along the road. Count lights and check darkness after generating the final terrain and barriers. |
| A working assembly showed an empty Components tree. | Give every emitted block exactly one primary path, then verify membership after scene conversion. |
| A valid PNG showed a generic cube. | Test the catalog reader. File existence alone cannot establish that the image is usable. |

## Agent procedure

1. **Record the baseline.** Identify the asset repository, engine revision, profile, world, project and linked source. Read project overrides and asset control IDs. Record existing changes. Back up files that will change outside the watched library. Use a disposable project for destructive tests.
2. **Agree on the contract.** Write down orientation, lanes per direction, mainline elevations, ramp count, clearance, entry coordinates, exclusions and survival budget. For München Flex use X for lower A94 with three lanes each way, Z for upper A99 with two, four loops and four direct ramps. Keep signs, trees and local roads out. The [static example](MuenchenOst/highway/MuenchenOst.vgs) is a shape reference. Its dimensions differ from Flex.
3. **Map movements.** Draw centerlines and a table of entry lane, collector, split, ramp, merge and destination. For a full cloverleaf trace four straight, four right and four left movements. Follow both lanes through each shared weaving area. Reject disappearing lanes, wrong-way joins and crossings at the same height.
4. **Build a cheap layout.** Generate only road strips and grades first. Give each independent alignment its own curve input. Derive lane centers, shoulders and median from the widths. Hold the crossing fixed. Expose one signed station offset per ramp end. Positive moves away from the crossing. Blend each moved endpoint into the editable bend. Keep zero equivalent to the approved layout.
5. **Make edits predictable.** Keep authored points separate from the sampled path. Document the XZ origin and automatic grade. Limit or flag out-of-range moves visibly. Check the swept width including shoulders. At a shared footprint resolve the intended road elevation before painting. Preserve separate height layers at the flyover.
6. **Finish from the joined footprint.** Paint the outside edge once. Stop the solid stripe at the fork nose and resume lane dashes after the split. Join walls and iron bars across grade changes. Use single posts on bends. Build hollow 1:1 banks with stone-brick backing, lit interiors, full-block bearings and centered H supports under exposed decks. Inspect the underside for floating spans and buried columns.
7. **Emit components last.** In a Python node iterate final geo.blocks() and call geo.add_to_group(path,x,y,z). Use paths such as Roadway/basalt, Roadway/white_concrete_powder, Barriers/iron_bars, Earthworks/dirt, Structure/smooth_stone and Lighting/torch. Group by block ID while preserving state properties. Assert disjoint membership and exact union with the output. Check parent hide, child solo and restore in the Outliner.
8. **Run the matrix below.** Compile the .vgs to a temporary .lasm with the matching Workbench CLI using run INPUT.vgs --out OUTPUT.lasm --eval. Reopen with eval OUTPUT.lasm. Inspect blocking diagnostics separately. Save a plan, merge close-up, bridge cross section, material counts and a before/after diff. A static export alone cannot exercise linked controls.
9. **Test in Minecraft.** Place the linked assembly in an isolated scene, select it and frame it with F. Open Properties → Assembly. Wait for each rebuild. Inspect the edited junction from above and at road height. Verify the scene reports the expected part count and no blocking messages. Reset the changed values individually, reload and compare the baseline. Leave the user’s original overrides intact. Keep viewer placement separate from copying blocks into the world.
10. **Release deliberately.** Preserve existing asset and input IDs, bump revision, validate the actual installed copy and check the thumbnail in search. For current readers use a PNG up to 384 × 384 and 2,000,000 bytes. Use a matching basename beside a loose assembly or preview.png inside a dedicated asset directory. Record the backup and rollback procedure. Publish only requested files. Exclude local paths, private scenes, logs and generated caches.

## Regression matrix

| Exercise | Pass condition |
|---|---|
| Fresh defaults and saved ten-curve instance at 3/2, 4/2, 4/4 and 2/2 | Correct through widths and seven clear air blocks above lane centers throughout. No second surface at a join. |
| Move one handle on a loop, direct ramp and approach. Reverse point order and try a deliberately invalid move. | Valid edits stay connected. Invalid ones explain the affected control and allow recovery. |
| Sweep every endpoint alone and opposing neighbors together. Direct range −12…+12, loop −10…+6. | No rail ends except external ports, dead lanes, white boxes or unexplained height jumps. |
| Replay northwest direct A94 merge +11, A99 split −10, loop A94 split −8, A99 merge +6. Reset and reopen. | Each edit survives the next. Restored block states, groups and alignment match baseline. |
| Night and underside checks | Inspect the banks, cavities, bridge median and merges. A simulated light flood is a screening test. Confirm actual in-game light levels separately. |
| Catalog and components | Search by full and partial name, including mün. Verify a distinct preview and selectable block-type leaves. |

These are acceptance tests for future work. The original live junction test covered the northwest controls. Automated coverage of other quadrants does not establish a full live sweep.

## Reusable agent request

> Use the highway notebook and this runbook. First report the source asset, coordinate convention, movement table and assumptions for my reference. Build a linked editable HDA with stable controls and a lightweight layout mode. Run the regression matrix on a copy, fix failures and repeat. Deliver the source, preview, test evidence, untested cases and rollback location. Preserve other projects and leave the approved scene editable. Ask before publishing or writing permanent world blocks unless I already requested it.

## What worked well (DiamondFlex case study)

The first immediately usable LLM-authored procedural interchange (**DiamondFlex**, a straight urban diamond interchange with 4 parallel slip ramps) succeeded by pairing the runbook above with five habits:

1. **Lock the contract before coding (/grill-me + /plan).** Resolve vertical separation, lane counts, crossroad behavior, retaining-wall vs. embankment mode, and marking style one decision at a time from reference imagery before writing any SOP code.
2. **One shared geometry module (common.py) across modular SOP stages.** Splitting 
oad_highway, 
oad_crossroad, 
oad_ramps, earthworks, arriers_lights, and heavy_groups while deriving every station, curb, bridge span, and gore offset from shared helpers prevented alignment drift across 2/1/1, 3/2/1, 4/2/2, Tight Urban, Sloped Embankment, and asymmetric offset presets.
3. **Match the real kit schematics block-for-block.** Inspecting highway_assets.py, Inntal, MuenchenOst, and CloverFlex directly avoided generic-looking geometry:
   - Keep the 3-block emergency safety lane (*Standstreifen*) on the Autobahn mainline, while placing white edge stripes flush against stone_brick_stairs gutter curbs on ramps and crossroads.
   - Fence only the Autobahn mainline and Autobahn slip ramps — leave Bundesstraße / arterial crossroads unfenced.
   - Reuse the authentic collum-H_01 (ov_h_frame) chamfered +-cross pier and flush underside cobblestone_stairs[half=top] bridge edge rounding instead of inventing protruding lips or mid-bars.
   - Carry retaining-wall pilasters and stringcourse ledges continuously under the overpass bridge, give embankments a 2-block flat dam_berm before the 1:1 slope, and never place torches on top of railings.
   - On curved/flared bridge decks (e.g. Charlottenplatz style), always extend the underlying deck slab and curb stairs out to `max(rx, rx_next)` so diagonal guardrail steps never float over air, and paint edge stripes across `min(rx, rx_prev) - 1 .. rx - 1` so stripes stay unbroken.
   - On sloped-embankment diamond ramps, angle the ramp diagonally inward as it descends (`z_ramp -> z_foot`) rather than holding a wide parallel offset down to `Y = 0` — this saves nearly 100 blocks of footprint and eliminates wasted dirt plateaus.
   - Include outer perimeter fences and rising slip-ramp floors inside `Earthworks/DIG` trench Heavymatics (clipped below the overpass bridge soffit) so excavation bots can dig the entire corridor cleanly.
   - Expose independent start/end heights and stub lengths (`Crossroad_North_Y/Stub`, `Crossroad_South_Y/Stub`) instead of mirroring approaches.
   - **Heavymatic cutaway & trench rules:**
     - Always expose a top-level `Cutaway_Mode` choice control (`0=ON, 1=CUTAWAY_ONLY, 2=WIREFRAME, 3=OFF`) under `Earthworks` so Vitruvius's live terrain cutaway activates.
     - Start `Earthworks/DIG` at road surface `Y = lo` (`>= 0`), **not** `Y = -1` — the `Y = -1` stone-brick layer only supports concrete powder over air/water and should not be excavated on solid ground.
     - Track the exact narrowing motorway + auxiliary taper + perimeter fence width per station `x` instead of using a constant bridge-width rectangle, and clip the trench BFS at the external port ends (`|X| <= hwy_half`, `-z_north <= Z <= z_south`) so motorway ends stay open.
     - Include retaining-wall & pilaster bays in `trench_floor` at `Y = 0` so no native terrain remains trapped inside wall recesses.
     - On stacked overpass bridges, emit **both** under-bridge `DIG` (`0 .. deck_h - 3`) and above-bridge `DIG` (`deck_h - 2 .. ground`) so terrain is cleared from the road below and off the bridge deck above.
   - See [WORKFLOW-IMPROVEMENTS.md](WORKFLOW-IMPROVEMENTS.md) for engine and plugin improvements identified during this build.
4. **Emit connected blockstates and test 3D lighting across every lane.** Explicitly computing 4-neighbor stone_brick_wall and iron_bars states in Python prevented disconnected posts in live .lasm assemblies. Running a 3D BFS light-flood assertion over every driving lane (including 4-lane outer lanes, gores, crossroad intersections, and hollow cavities) caught dark pockets automatically.
5. **Tight visual + CLI iteration loop.** Combining a zero-dependency local verifier & PNG renderer (plan.png, gore_closeup.png, ridge_section.png, 384x384 preview.png), a 7-config Workbench CLI matrix, and direct linked installation into sp:New World let us converge from first draft to a production-ready asset (with rising-ramp & fence-inclusive Heavymatic trench excavation) in three focused visual passes.
