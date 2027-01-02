# Vitruvius Assets

Version-controlled source repository for procedural HDA generators (`.vgs` GraphScript and `.py` Python node scripts) used with [Vitruvius](https://github.com/GermanCGArtist/Vitruvius) and [Liskov](https://github.com/GermanCGArtist/Liskov) servers — plus a **browser-based 3D HDA Viewer** that lets you inspect every generator and tweak all of its parameters live.

> **Live viewer:** Enable GitHub Pages (deployed automatically by `.github/workflows/pages.yml` to `https://germancgartist.github.io/Vitruvius-Assets/`).

## Highway design

[Interchange design notes and release checklist](assets/highways/README.md) � [Roadway and bridge kit](assets/highways/Inntal/highway/) � 3 full builds, 22 reusable sections and 7 highway HDAs.

## Asset catalog

| Asset | Category | Engine | Source | Description |
|---|---|---|---|---|
| **DiamondFlex** | Infrastructure | Python | [DiamondFlex.vgs](assets/highways/DiamondFlex/highway/DiamondFlex.vgs) | Parametric straight urban diamond interchange with Tight Urban retaining walls or diagonal 1:1 embankment ramps, Straight or Charlottenplatz rounded bridge, independent N/S crossroad heights & lengths, and rising-ramp trench Heavymatics. |
| **Dreieck Inntal** | Infrastructure | Python | [Inntal.vgs](assets/highways/Inntal/highway/Inntal.vgs) | Three-arm interchange with a loop and twin decks. |
| **Kreuz M�nchen-Ost** | Infrastructure | Python | [MuenchenOst.vgs](assets/highways/MuenchenOst/highway/MuenchenOst.vgs) | Compact cloverleaf with collectors and four direct ramps. |
| **Dallas High Five** | Infrastructure | Python | [HighFive.vgs](assets/highways/HighFive/highway/HighFive.vgs) | Five road elevations with eight directional connectors. |
| **Procedural Canal** | Infrastructure | Python | [\canal_hda.vgs\](assets/canal/canal_hda.vgs) | Material-efficient 1D straight & 2D XZ-routed canal (Curved Bend, S-Curve, T-Junction, X-Crossing, or drawn multi-branch \Canal_Route\ with \Corner_Fillet\), water plane at Y=0, extruded \smooth_stone\ coping & pilasters over recessed single-layer \stone_bricks\ walls, 100% \stone_bricks\ floor, untouched natural \Trench_Bench\, and extendable Heavymatic stepped \DIG\ trench (up to 128 blocks). |
| **Dam Generator** | Infrastructure | Native | [`dam_generator_hda.vgs`](assets/dam_generator/dam_generator_hda.vgs) | 6-mode stepped embankment & bridge abutment generator with Enderman-safe backing, corner bevels, cutouts, and group-tagged weathering (24 HDA parameters). |
| **Brutalist Bot Base** | Bot Bases | Native | [`brutalist_bot_base_hda.vgs`](assets/brutalist_bot_base/brutalist_bot_base_hda.vgs) | Mirror-symmetric 31×31 diagrid bot base on stilts with chamfered columns, double-chest dump stories, bed stories, crown canopy, and swappable stair/joint blocks (10 HDA parameters). |
| **Manhattan Bot Base (Stilts)** | Bot Bases | Native | [`manhattan_bot_base_stilts.vgs`](assets/manhattan_bot_base_stilts/manhattan_bot_base_stilts.vgs) | Pure native-node 32×32 Manhattan bot base on adjustable stilts with switchback stairs, ops hub, beds, and bulk storage. |
| **Manhattan Bot Base (Python)** | Bot Bases | Python | [`manhattan_bot_base.vgs`](assets/manhattan_bot_base/manhattan_bot_base.vgs) | Fleet-sized 32×32 multi-story base driven by bot count and target storage capacity (14 `@param` controls). |
| **Tree & Shrub Generator** | Nature | Python | [`custom_tree_generator.py`](assets/custom_tree_generator/custom_tree_generator.py) | 6 tree/shrub species (Oak, Pine, Willow, Ancient, Pale Oak, Birch) with bark gradients, roots, canopy spread, and material overrides. |
| **Twisted Ribbon Tower** | Architecture | Python | [`ribbon_tower_generator.vgs`](assets/ribbon_tower_generator/ribbon_tower_generator.vgs) | Superellipse twisting ribbon skyscraper with optional diagrid, stripes, sky lobby, core cutout, workstation pods, and arched crown. |
| **Skyscraper Generator** | Architecture | Python | [`skyscraper_generator.vgs`](assets/skyscraper_generator/skyscraper_generator.vgs) | Polygonal twisting/tapering skyscraper with diagrid/column/fin lattice, sky gardens, mechanical floors, pods, and spire. |
| **Skyscraper Lattice** | Architecture | Python | [`skyscraper_lattice.vgs`](assets/skyscraper_lattice/skyscraper_lattice.vgs) | Multi-node Python pipeline (`Base → Facade → Lattice`) demonstrating group propagation across a parabolic tower. |
| **Shulker Box Loader (1wt)** | Redstone | Python | [`shulker_box_loader_hda.vgs`](assets/shulker_box_loader/shulker_box_loader_hda.vgs) | 1-wide tileable hopper-speed shulker box loader (`1×5×7`, from `Shulkerbox_loader_01` by rablco) with comparator facing auto-fix, alternating concrete striping, redstone-safety checks, per-set toggleable dynamic signs, Heavymatic boxes, and flow guides/handles (27 HDA parameters). |
| **Shulker Box Unloader (1wt)** | Redstone | Python | [`shulker_box_unloader_hda.vgs`](assets/shulker_box_unloader/shulker_box_unloader_hda.vgs) | Dustless 1-wide tileable hopper-speed shulker box unloader (`1×4×6`, from Samos-Raffq) with alternating concrete striping, redstone-safety checks, per-set toggleable dynamic signs, Heavymatic boxes, and flow guides/handles (26 HDA parameters). |
| **Shulker Box Station (Combo)** | Redstone | Python | [`shulker_box_station_hda.vgs`](assets/shulker_box_station/shulker_box_station_hda.vgs) | Combo loader + unloader station with 3 layout modes (Side-by-side, Facing Aisle, Stacked), independent slice counts, cyan/orange accents, and 6 independent per-module sign toggles (35 HDA parameters). |

Compiled `.lasm` bundles and `.litematic` exports are intentionally `.gitignore`d — keep clean diffable source (`.vgs` / `.py`) in git and publish compiled assets to your Liskov server library (or GitHub Releases) for in-game use.

## Browser HDA Viewer

The static web viewer in [`viewer/`](viewer/) parses `.vgs`, `.lasm`, and `.py` files directly in the browser with no build step:

- **Pure-native `.vgs` HDAs** execute instantaneously in pure JavaScript (exact port of Vitruvius's `GraphScript`, `GraphEvaluator`, `NodeMath`, `Expression`, `Shapes`, `Noise`, and block-state rotation/mirror rules).
- **Python-node `.vgs` and standalone `.py` scripts** lazy-load [Pyodide](https://pyodide.org/) in WebAssembly so the real scripts run verbatim with Vitruvius's `geo`, `noise`, `hash`, `guides`, `handles`, and `validation` APIs.
- **Interactive 3D viewport** (Three.js instanced meshes with interior culling, directional stairs/slabs/beds/chests/torches, Y-layer slicing, hover block inspector, chunk grid, camera presets, PNG screenshots).
- **Full HDA parameter inspector** with collapsible `paramUi` folders, tooltips, units, sliders, toggles, dropdowns, block autocomplete pickers with live color swatches, shareable URL hash state, JSON parameter export, patched source export, and drag-and-drop support for local `.vgs` / `.lasm` / `.py` files.

### Run locally

```bash
python -m http.server 8000
# Open http://localhost:8000/viewer/
```

### Run headless evaluator tests

```bash
node viewer/test/verify_evaluator.mjs
```

## Using in Vitruvius

- Open a `.vgs` file via **File → Graph script…** (or the Vitruvius MCP server's `run_script`) inside the Assembly Workbench.
- Open a `.py` generator by pasting it into a **Utility → Python** node.
- Save to your local or Liskov server library to share compiled bundles and thumbnails with players in-game.

## License

[MIT](LICENSE)
