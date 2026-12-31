# DiamondFlex — Procedural Urban Diamond Interchange

Parametric Vitruvius HDA for a straight urban **Diamond Interchange** (*Anschlussstelle in Rautenform / enge Raute*), inspired by Berlin A100 (Tempelhofer Damm / Oberlandstraße), Paris Blvd Périphérique (Porte d'Ivry), I-66 Ballston, and Stuttgart Charlottenplatz.

## Key Features

- **Straight Autobahn mainline (X-axis, `Y = 0`):** Configurable `2–4` lanes/dir (default `3`), 3-block emergency safety lane (*Standstreifen*), central dirt median, long deceleration/acceleration tapers (`Taper_Length`), painted gore chevron wedges, and highway-only `smooth_stone` + `iron_bars` acoustic perimeter fencing.
- **Perpendicular arterial / Bundesstraße crossroad (Z-axis, `Y = +10` over bridge):** Configurable `1–2` lanes/dir (default `2`), unfenced approaches, independent North (`-Z`) & South (`+Z`) end heights (`Crossroad_North_Y`, `Crossroad_South_Y`) and stub lengths (`Crossroad_North_Stub`, `Crossroad_South_Stub`), plus flush intersection boxes and off-ramp stop bars.
- **Two Ramp Earthwork Modes (`Ramp_Style`):**
  - **Tight Urban (Retaining Wall):** Sculpted stone-brick retaining wall right beside the highway with vertical `smooth_stone` buttress pilasters every 8 blocks, `Y = 3` stringcourse ledge with recessed bay lighting, and continuous structure right through under the bridge.
  - **Sloped Embankment (1:1):** Ramps angle diagonally sideways down the 1:1 hollow earth dam (saving ~96 blocks of length and >20k blocks) with 1:1 stepped slopes wrapping smoothly under the outer ends of the bridge.
- **Two Overpass Bridge Styles (`Bridge_Style`):**
  - **Straight (Standard):** Authentic `collum-H_01` chamfered `+`-cross H-frame median pier and flush underside `cobblestone_stairs[half=top]` edge rounding.
  - **Rounded (Charlottenplatz):** Straight through lanes with sweeping circular-fillet rounded bridge wings flowing seamlessly into all four slip ramps.
- **Heavymatic Trench Excavation (`Trench = 1`):** Emits coalesced `Earthworks/DIG`, `Earthworks/CLEAR`, and `Earthworks/PROTECT` boxes covering the Autobahn mainline, rising slip-ramp trenches (floor rises with ramp elevation), and outer perimeter fences, clipped cleanly below the bridge soffit.
- **Production-ready details:** Connected 4-neighbor `stone_brick_wall` and `iron_bars` states, recessed `stone_brick_stairs` gutters, flat `Dam_Berm + 1` margin outside fences before 1:1 hollow slopes, zero torches on railings, verified 0-dark-spot 3D BFS lighting across every lane and cavity, `Layout_Only` draft switch, swappable `block_state_input` kit materials, and disjoint `geo.add_to_group` components.

## Parameters

| Folder | Controls |
|---|---|
| **Lanes** | `Highway_Lanes` (2–4), `Crossroad_Lanes` (1–2), `Ramp_Lanes` (1–2) |
| **Geometry** | `Ramp_Style`, `Crossroad_Approach`, `Crossroad_North_Y`, `Crossroad_South_Y`, `Crossroad_North_Stub`, `Crossroad_South_Stub`, `Ramp_Grade` (8–16), `Taper_Length` (24–80), `Highway_Stub` (8–32), `Dam_Berm` (1–4) |
| **Quadrant Offsets** | `SW_Off_Offset`, `SE_On_Offset`, `NE_Off_Offset`, `NW_On_Offset` (`-16..+16`) |
| **Structure** | `Clearance` (5–9), `Bridge_Style` (Straight / Rounded Charlottenplatz), `Noise_Fence`, `Lighting` |
| **Earthworks** | `Heavymatics`, `Trench`, `Trench_Surface_Y` (0–48), `Trench_Bench` (1–6) |
| **Materials** | `Pavement`, `Marking_Block`, `Subbase_Block`, `Deck_Block`, `Verge_Block` |
| **Preview** | `Layout_Only` |

## Rebuild & Verify

From the Vitruvius repository root (with Python 3.10+):

```sh
python assets/highways/DiamondFlex/tools-dev/build.py
python assets/highways/DiamondFlex/tools-dev/test_diamond.py
```

Default build (`3/2/1`, Tight Urban, Straight Bridge, Trench enabled): `124,209` blocks, `587 × 19 × 385` bounds, `1,701` Heavymatic regions.
