# Vitruvius Workflow & Engine Improvements (Lessons from DiamondFlex)

Concrete engine fixes and authoring-workflow tools identified while building, visually iterating, and validating **DiamondFlex** in live Minecraft scenes.

## 1. Engine Fixes (High Priority)

### A. Auto-connect `WallBlock`, `IronBarsBlock`, and `FenceBlock` in Live Evaluation
- **Current gap:** `WorkbenchFiles.java` already runs `WallConnections.connect(...)` and `FenceBlock`/`IronBarsBlock` neighbor connection when writing `.litematic` files, but live linked `.lasm` assemblies evaluated via `GraphEvaluator` → `SceneOutput` → `LiveScene` skip this pass. Bare `minecraft:stone_brick_wall` blocks render as disconnected posts unless every HDA reimplements 4-neighbor connection logic in Python.
- **Improvement:** Extract the neighbor-connection pass into a shared post-processor and run it automatically on evaluated assembly geometry before pushing to `LiveScene` / `GhostPreviewCache` (plus optional `StairBlock` inner/outer corner solving).

- **Partial cardinal-property rotation bug (`BlockStateTransform.java:91`):** `applyRot` only rotates `north/east/south/west` when all 4 keys are present; partial states like `iron_bars[east=true,west=true]` fail to rotate 90 degrees when an asset is rotated in-scene. Rotate whenever any cardinal key is present (defaulting omitted sides to `false`/`none`).

### B. Viewport Picking Fixes (`Picking.java`, `PickMath.java`, `LiveScene`)
- **Far-away picking:** `Picking.MAX_DIST` is hardcoded to `512.0`, which stops short of 500–600-block highway interchanges. Scale pick distance dynamically with scene bounds (e.g. `max(2048.0, sceneRadius * 4)`) and restrict voxel traversal to ray-AABB intervals.
- **Selecting assets behind / wrong asset when close:** `Picking.schematicSurface(...)` returns only a `BlockPos` without the owning node UUID, so `PickMath.choose(...)` falls back to `FrontOrder` across all overlapping AABBs — and `rayBox` returns `tmin = 0` when the camera is inside a large asset's AABB. Return the actual **owner UUID** of the hit voxel directly from `LiveScene` and ignore enclosing boxes when a closer surface is hit.

### C. Gizmo Usability & Hitbox Alignment (`GizmoLayout.java`, `Gizmo.java`, `ViewMath.java`)
- **Unusable from far away:** `GizmoLayout.arrow(...)` disables arrows whenever `pxPerBlock < 2.0`, disabling all three move axes and the XZ plane handle at 300+ blocks even when perpendicular to the camera. Replace with a view-angle foreshortening check (`abs(dot(axisDir, camForward)) < 0.96`).
- **Click hitbox offset:** Unify projection, drawing, and hit-testing on the exact same viewport dimensions, actual rendered camera FOV/projection matrix (`GameRenderer.getFov`), and DPI-consistent cursor coordinates, and hit-test directly against the last `drawn` `GizmoLayout` on mouse press.

### D. Heavymatic Cutaway & Trench QA Helpers
- **Automatic `Cutaway_Mode` warning:** Warn in the Workbench / Properties panel whenever an HDA emits `Earthworks/DIG` boxes without exposing a `Cutaway_Mode` control.
- **Cutaway & Trench Linter:** Flag `DIG` boxes that (a) cut below `Y = 0` into concrete-powder support layers, (b) leave native terrain trapped on top of stacked bridge decks or inside retaining-wall bays, or (c) seal off external road port ends with end-wall slopes.

## 2. Authoring & QA Workflow Tools (Plugin / Editor Roadmap)

1. **Zero-click Live Hot-Reload (`--watch`):** Watch linked `.vgs` / `.lasm` files on disk and re-evaluate off the render thread, swapping the live ghost preview in-place without reloading the world or losing camera/selection state.
2. **Automated Multi-Angle Camera Rig (MCP / CLI):** Named camera presets per asset (`top_plan`, `under_bridge`, `gore_closeup`, `retaining_wall`, `pier_detail`, `night_lighting`) that capture real in-game or headless shaded screenshots before/after every edit for automated visual regression diffing.
3. **Toggleable Live Viewport QA Overlays:**
   - **Block-Light Heatmap:** Highlights any walkable/drivable block with light level `0` (mob-spawnable) in red.
   - **Clearance Envelope:** Flags voxels where headroom above declared routes is `< Clearance`.
   - **Blockstate & Rail Linter:** Highlights unconnected walls/bars, flipped stair facings, floating torches, and isolated wall posts.
   - **Interactive X/Y/Z Slice Plane:** Clipping plane to inspect hollow embankment shells, pier footings, and bridge bearings without flying inside blocks.
4. **One-Click Parameter Matrix Runner:** Sweeps preset combinations (`2/1/1`, `3/2/1`, `4/2/2`, `Embankment`, `Rounded Bridge`, `Layout_Only`) and emits a single Markdown/HTML QA report with block counts, bounding volume vs. the 16M Workbench limit, Heavymatic overlap counts, lint errors, and side-by-side thumbnails.
5. **Reusable Road & Structure Kit Module (`vitruvius.road`):** Ship standard Autobahn/Bundesstraße/ramp cross-sections, `collum-H_01` / `Y_FRAME` piers, retaining-wall bay patterns, and quintic S-curve / gore-chevron primitives directly inside the Python sandbox.

## 3. Engine & Tooling Improvements (Lessons from Procedural Canal)

High-leverage engine features identified while building and stress-testing **Canal** across a live 1,321-block, 16-wide terrain-cut route:

1. **Native Java 2D/3D Curve SDF & Trench Coalescer (`curve1.nearest(x, z)`, `geo.dig_trench(...)`):**
   - Curve-driven HDAs currently reimplement ~200 lines of polyline filleting, capsule spatial-hash grids, SDF projection, and X/Z-run `role_box` coalescing inside interpreted `PyScript`, burning 80%+ of the 50M-step budget on 1km+ routes.
   - Exposing native Java `curve1.nearest(x, z)` (returning `(dist, signed_d, s, tx, tz, branch_idx, end_proj)`) and a native `geo.coalesce_roles()` / `geo.trench_dig(...)` helper would cut 1.3km evaluation times from ~8s to <300ms and eliminate massive boilerplate across highway, rail, tunnel, and canal HDAs.
2. **Per-Node Step-Budget Profiler (`--profile` & Assembly Panel Breakdown):**
   - Hitting the 50M-step cap currently reports only a single line number (`Line 412: over 50000000 steps`) without showing which stage or loop burned the budget. Showing per-node step count, `% of 50M budget`, and wall-clock ms in both the Properties panel and `workbenchCli` lets authors spot scaling bottlenecks early.
3. **2D Planar Lock & Live Corner-Fillet Mode in In-Game `Draw Curve`:**
   - For water infrastructure (canals, harbors, locks, aqueducts), drawing control points across hilly terrain snaps points to varying Y elevations and creates sharp polyline kinks.
   - Adding a `paramUi.curveMode="2d"` (Lock Y plane) flag and built-in live corner-fillet preview radius directly on `CURVE_INPUT` makes long map-scale drawing effortless.
4. **Fast Region Heightmap Query (`terrain.max_solid_y(x0, z0, x1, z1)`) & Trench-Cliff Linter:**
   - Querying `terrain.solid_y(x, z)` column-by-column across a wide outer trench envelope is expensive when most of the route crosses flat plains. A fast chunk-heightmap `max_solid_y` lets HDAs auto-size upward trench reach to the tallest hill along the route without manual `Trench_Surface_Y` guessing or sheer cutoff cliffs.
   - Pairing this with a viewport overlay highlighting vertical cliff walls `> 2` blocks left at `DIG` boundaries would catch cutoff cliffs instantly.
5. **Dirty-Segment Streaming / Local Re-evaluation on Long `CURVE_INPUT` Routes:**
   - Dragging a single control point on a 1.3km+ route currently re-evaluates the entire alignment. Re-evaluating only segments affected by the moved handle (or streaming via `AlignmentChunker` with seamless overlap) would keep editing interactive even at multi-kilometer scales.
6. **1-to-1 `PyScript.java` ↔ Browser Viewer (`python_runner.js`) Parity & Strict-Subset Linter:**
   - Differences between Pyodide/CPython and `PyScript.java` (missing `terrain` shim in `python_runner.js`; missing `getattr()` in `PyScript.java`) cause "works in browser, fails in Minecraft" bugs and vice versa. Keep `python_runner.js` API-synced with `PythonNode.java` (including `terrain` + interactive curve preview) and ship a CLI `lint` check flagging unsupported Python constructs (`getattr`, `try/except`, `class`).
7. **Survival Bill-of-Materials & Buried-Block Efficiency Summary:**
   - Display a compact material breakdown (solid blocks vs. water/air, buried-vs-exposed block ratio, and `DIG` excavation volume in blocks/shulkers) right in the Assembly Inspector so survival builders can immediately evaluate material cost while iterating.

---

## 3. High-Impact Engine & Workflow Features (Lessons from Highway Tunnel Flex)

Building and iterating **Highway Tunnel Flex** against live forested mountains and asymmetric valleys surfaced six engine improvements that would eliminate the majority of manual trial-and-error in future terrain-hugging HDAs:

### A. Automatic Bounding-Box Live Terrain Sampling for Parametric Assets (`WorldTerrainSampler.java`)
- **Current gap:** `WorldTerrainSampler.sample(...)` only populates `TerrainProfile` (`terrain.has_data = True`) when a `Curve` is drawn/sampled in `WorldCurveEditor` or `AlignmentProfilePanel`. Standard parametric assemblies placed directly in a scene without a curve always evaluate with `terrain.has_data == False`, forcing authors to invent blind fallback sliders (`Trench_Surface_Y`, `Clear_Trees_Floor_Y`, manual Left/Right flank toggles) and causing unavoidable tree stumps or terrain conflicts on asymmetric hills.
- **Improvement:** Auto-sample a lightweight `TerrainProfile` across any placed assembly's XZ footprint (+ configurable margin, e.g. 24–32 blocks) whenever an assembly is placed, moved, or reloaded in a live `ClientLevel` — exposing `terrain.solid_y(x, z)`, `terrain.surface_y(x, z)`, and `terrain.water_y(x, z)` to **all** Python nodes even without a wired `curve_input`. Add a `"Re-sample Terrain"` button beside **Reload** in the Properties panel. With automatic live terrain, cut-vs-fill portal cheeks, re-turfed cut slopes, auto-seated valley dams, and surgical tree clearing (`solid_y + 1 .. surface_y`) work out of the box with zero extra sliders.

### B. Dedicated Vegetation-Only Heavymatic Role (`RegionRole.CLEAR_TREES` / `VEGETATION`)
- **Current gap:** `RegionRole.CLEAR.cutsTerrain()` returns `true` (`RegionRole.java:26`), so `CLEAR` visually slices solid rock and dirt in Vitruvius's cutaway preview (`CutawayMask.java:90`) identically to `DIG`. Without live terrain data, clearing trees over a sloped hillside or mountain portal with `CLEAR` carves a quarry into the mountain.
- **Improvement:** Add a vegetation-filtered role (or block-tag filter on `role_box(..., filter="#minecraft:logs,#minecraft:leaves")`) whose cutaway mask **only hides logs, leaves, and plants** (`BlockTags.LOGS`, `BlockTags.LEAVES`, replaceable plants) while leaving dirt, grass, and stone 100% untouched. That turns tree clearing into a single safe box over approaches, dams, and portal mouths — zero rock quarries, zero chopped half-stumps, and clean bot handoff to Heavymatica/Manhattan.

### C. Surface-Aware Terrain Re-Turfing / Ground-Blend Post-Process
- **Current gap:** Excavated `Earthworks/DIG` cut slopes expose raw Minecraft `stone` and `dirt` steps, and offline HDA-generated earth flanks (`grass_block`/`dirt`) show up as harsh schematic-conflict ghost overlays wherever they touch existing natural hills.
- **Improvement:** Support a `"FILL_IF_AIR"` / terrain-blending placement mode (or `geo.set_if_air` / `RegionRole.FILL` earth-blending primitive) that only fills voids where natural solid terrain is below the target grade, plus an optional post-`DIG` surface dress (`grass_block` + `dirt` over newly exposed cut faces) so tunnel portals and highway cuts blend into Minecraft mountains organically.

### D. `PyScript` Closure Support & Early Sandbox Lint (`PyScript.java` / `WorkbenchCli`)
- **Current gap:** Nested `def` closures capturing outer locals pass CPython unit tests silently and only fail at runtime in Vitruvius (`name 's_g0' is not defined`) when a specific parameter branch (like `Exit_Y != 0`) executes.
- **Improvement:** Either support lexical closure capture in `PyScript.java` or emit a compile-time static lint error in `workbenchCli validate` / `run` whenever a nested `def` references an enclosing non-global variable — plus report per-node step counts (`steps / 50,000,000`) in `workbenchCli eval --stats` so authors see step-budget headroom before hitting the 50M ceiling on long splines.

### E. Live Terrain Snapshot Support in `workbenchCli` & Browser Viewer (`python_runner.js`)
- **Current gap:** `workbenchCli eval` and the browser viewer's `python_runner.js` run with `terrain.has_data == False` (and `python_runner.js` omits the `terrain` global unless shimmed). Authors cannot headlessly test or visually preview terrain-adaptive grading in CLI/CI.
- **Improvement:** Add `--terrain synthetic:mountain|valley|oblique` or `--terrain snapshot.json` (exported straight from a live Minecraft scene!) to `workbenchCli eval` and `matrix`, and expose a default `terrain` stub (`has_data = False`) in `python_runner.js`.

### F. One-Click Heavymatic Region Visibility & Cutaway Inspector
- **Current gap:** Debugging why a specific voxel got cut (e.g. `Earthworks/DIG` vs `Earthworks/CLEAR` vs `Earthworks/Clear_Trees`) requires hovering blindly or toggling regions one by one.
- **Improvement:** Show the exact **Heavymatic region name, role, and Y-range** in the hover tooltip whenever the crosshair hits a cutaway face, and allow per-region color/wireframe soloing right in the Outliner/Properties panel.
