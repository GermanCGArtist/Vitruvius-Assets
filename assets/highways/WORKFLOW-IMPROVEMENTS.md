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
