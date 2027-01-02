"""Parameter definitions for Highway_Tunnel procedural HDA."""

# key -> (py_type, label, default, lo, hi, folder, unit, tooltip, widget, choices, visible_when)
NUM_CONTROLS = {
    # Alignment
    "turn_angle": (
        "int", "Turn_Angle", 90, -90, 90, "Alignment", "deg",
        "Horizontal bend angle in degrees (0 = straight tunnel, +90 = right turn S->W, -90 = left turn S->E). Ignored when Tunnel_Route curve is wired.",
        "SLIDER", None, None,
    ),
    "curve_radius": (
        "int", "Curve_Radius", 64, 36, 256, "Alignment", "blocks",
        "Centerline turning radius for curved tunnels (64 keeps inner twin bore smooth and spacious).",
        "SLIDER", None, None,
    ),
    "entry_tunnel_len": (
        "int", "Entry_Tunnel_Len", 52, 8, 512, "Alignment", "blocks",
        "Straight tunnel length from entry portal into the mountain before the curve begins.",
        "SLIDER", None, None,
    ),
    "exit_tunnel_len": (
        "int", "Exit_Tunnel_Len", 36, 8, 512, "Alignment", "blocks",
        "Straight tunnel length from the end of the curve to the exit portal.",
        "SLIDER", None, None,
    ),
    "entry_approach_len": (
        "int", "Entry_Approach_Len", 32, 6, 384, "Alignment", "blocks",
        "Open roadway approach length before the entry portal (for joining existing highway).",
        "SLIDER", None, None,
    ),
    "exit_approach_len": (
        "int", "Exit_Approach_Len", 32, 6, 384, "Alignment", "blocks",
        "Open roadway approach length after the exit portal.",
        "SLIDER", None, None,
    ),
    # Grade
    "exit_y": (
        "int", "Exit_Y", 0, -32, 32, "Grade", "Y",
        "Target road elevation at the exit relative to entry Y=0 (positive climbs, negative descends).",
        "SLIDER", None, None,
    ),
    "grade_run": (
        "int", "Grade_Run", 12, 6, 24, "Grade", "blocks/Y",
        "Target minimum horizontal run per 1-block elevation step.",
        "SLIDER", None, None,
    ),
    "grade_zone": (
        "int", "Grade_Zone", 0, 0, 2, "Grade", "",
        "Where the elevation change to Exit_Y is applied.",
        "CHOICE", ["Full Tunnel", "Inside Curve Only", "Entire Asset"], None,
    ),
    # Cross-Section
    "profile": (
        "int", "Profile", 0, 0, 1, "Cross-Section", "",
        "Roadway cross-section preset: Autobahn 2x twin-bore (matches basic_autobahn_2x_b) or Bundesstrasse single-bore.",
        "CHOICE", ["Autobahn 2x (Twin-Bore)", "Bundesstrasse (Single-Bore)"], None,
    ),
    "lanes_per_dir": (
        "int", "Lanes_Per_Dir", 2, 1, 3, "Cross-Section", "lanes",
        "Driving lanes per direction (Autobahn 2x default=2, expandable to 3; Bundesstrasse standard=1, wide=2).",
        "SLIDER", None, None,
    ),
    "tunnel_style": (
        "int", "Tunnel_Style", 0, 0, 1, "Cross-Section", "",
        "Bore architecture: Deep Vaulted Arch (tunnel_deep_a) or Low Ribbed Box (tunnel_low_a).",
        "CHOICE", ["Deep Vaulted Arch (tunnel_deep_a)", "Low Ribbed Box (tunnel_low_a)"], None,
    ),
    "clearance": (
        "int", "Clearance", 7, 6, 10, "Cross-Section", "blocks",
        "Minimum clear vertical headroom above every driving lane and shoulder.",
        "SLIDER", None, None,
    ),
    "cross_passages": (
        "int", "Cross_Passages", 1, 0, 1, "Cross-Section", "",
        "Carve arched emergency pedestrian cross-passages between twin bores (Autobahn 2x only).",
        "TOGGLE", None, "Profile=0",
    ),
    "cross_passage_spacing": (
        "int", "Cross_Passage_Spacing", 48, 24, 96, "Cross-Section", "blocks",
        "Longitudinal spacing between twin-bore emergency cross-passages.",
        "SLIDER", None, "Profile=0",
    ),
    # Portals & Approaches
    "portal_style": (
        "int", "Portal_Style", 0, 0, 3, "Portals", "",
        "Grounded portal style based on the premade Bundesstrasse/Autobahn tunnel portal schematics.",
        "CHOICE", [
            "Oblique Scarfed Arch (portal_deep_a)",
            "Curved Canopy Brow (var_01)",
            "Stepped Wingwall Headwall (var_02)",
            "Parapet Overpass + Vented Trench (var_03)",
        ], None,
    ),
    "approach_wall_len": (
        "int", "Approach_Wall_Len", 12, 0, 32, "Portals", "blocks",
        "Length of retaining/vented trench walls extending outside each portal into the hillside cut.",
        "SLIDER", None, None,
    ),
    "noise_fence": (
        "int", "Noise_Fence", 1, 0, 2, "Portals", "",
        "Autobahn acoustic fence style on open approaches: Plinth matches DiamondFlex/existing Autobahn (smooth_stone sill at Y+1, posts every 6 at r_curb+2); Classic matches basic_autobahn_2x_b (dirt base, posts every 8 at r_curb+4).",
        "CHOICE", ["Off", "Autobahn Plinth (DiamondFlex)", "Classic Dirt (basic_autobahn_2x_b)"], "Profile=0",
    ),
    "fence_offset": (
        "int", "Fence_Offset", 0, 0, 6, "Portals", "blocks",
        "Lateral offset outside outer curb for Noise_Fence (0 = Auto: +2 for Plinth, +4 for Classic; 1..6 = manual override).",
        "SLIDER", None, "Profile=0",
    ),
    "lighting": (
        "int", "Lighting", 1, 0, 1, "Portals", "",
        "Place verified mob-proof off-railing torches on tunnel walkways, cross-passages, portal rims, and approaches.",
        "TOGGLE", None, None,
    ),
    # Earthworks
    "tunnel_cover": (
        "int", "Tunnel_Cover", 0, 0, 3, "Earthworks", "",
        "Optional bulk earth cover along the tunnel barrel behind portals (use Entry/Exit_Portal_Earth below for targeted dirt/grass integration on specific portal flanks & crowns).",
        "CHOICE", ["Off", "Portal Roof Cap (Organic)", "Portal Hillside Mound", "Entire Tunnel Mound"], None,
    ),
    "entry_portal_earth": (
        "int", "Entry_Portal_Earth", 0, 0, 4, "Earthworks", "",
        "Targeted dirt & grass earth integration at the ENTRY portal (Left/Right are as viewed looking INTO the entry portal).",
        "CHOICE", ["Off", "Crown + Saddle Collar", "Right Flank (+Crown)", "Left Flank (+Crown)", "Both Flanks (+Crown)"], None,
    ),
    "exit_portal_earth": (
        "int", "Exit_Portal_Earth", 0, 0, 4, "Earthworks", "",
        "Targeted dirt & grass earth integration at the EXIT portal (Left/Right are as viewed looking INTO the exit portal).",
        "CHOICE", ["Off", "Crown + Saddle Collar", "Right Flank (+Crown)", "Left Flank (+Crown)", "Both Flanks (+Crown)"], None,
    ),
    "portal_earth_depth": (
        "int", "Portal_Earth_Depth", 10, 2, 24, "Earthworks", "blocks",
        "How far below road Y the grounded dirt/grass portal flank apron slopes down into valleys (always auto-includes Embankment_Depth).",
        "SLIDER", None, "Entry_Portal_Earth!=0||Exit_Portal_Earth!=0",
    ),
    "portal_earth_slope": (
        "int", "Portal_Earth_Slope", 2, 1, 3, "Earthworks", "run/rise",
        "Horizontal blocks per 1-block drop along Entry/Exit_Portal_Earth flanks (2 = natural 1:2 hillside apron).",
        "SLIDER", None, "Entry_Portal_Earth>=2||Exit_Portal_Earth>=2",
    ),
    "cover_length": (
        "int", "Cover_Length", 48, 8, 256, "Earthworks", "blocks",
        "Distance behind each portal covered by the earth cap/mound when Tunnel_Cover is on portal ends.",
        "SLIDER", None, "Tunnel_Cover=1||Tunnel_Cover=2",
    ),
    "cover_thickness": (
        "int", "Cover_Thickness", 2, 1, 8, "Earthworks", "blocks",
        "Base earth & grass thickness directly over the tunnel crown (modulated organically with Perlin noise).",
        "SLIDER", None, "Tunnel_Cover!=0",
    ),
    "cover_slope": (
        "int", "Cover_Slope", 2, 1, 3, "Earthworks", "run/rise",
        "Horizontal blocks per 1-block drop along side slopes in Portal Hillside Mound / Entire Tunnel Mound modes.",
        "SLIDER", None, "Tunnel_Cover=2||Tunnel_Cover=3",
    ),
    "heavymatics": (
        "int", "Heavymatics", 1, 0, 1, "Earthworks", "",
        "Emit coalesced Earthworks/DIG (interior-only in mountain, curved amphitheater on approaches), CLEAR, and PROTECT boxes.",
        "TOGGLE", None, None,
    ),
    "approach_trench": (
        "int", "Approach_Trench", 1, 0, 1, "Earthworks", "",
        "Emit curved 1:1 Earthworks/DIG cut slopes on open approaches outside the tunnel portals.",
        "TOGGLE", None, None,
    ),
    "clear_trees": (
        "int", "Clear_Trees", 1, 0, 1, "Earthworks", "",
        "Toggle Earthworks/Clear_Trees Heavymatics (clears trees over approaches, dams, and portal cuts without ever cutting mountain rock).",
        "TOGGLE", None, None,
    ),
    "clear_trees_margin": (
        "int", "Clear_Trees_Margin", 6, 0, 16, "Earthworks", "blocks",
        "Extra horizontal clearing margin outside the approach road, dam embankment toe, and portal cut rim.",
        "SLIDER", None, "Clear_Trees=1",
    ),
    "clear_trees_floor_y": (
        "int", "Clear_Trees_Floor_Y", 0, -24, 16, "Earthworks", "Y",
        "Lowest Y (relative to local road) for Clear_Trees when no live terrain curve is sampled (set negative, e.g. -6, to clear valley trees down a dam slope; automatic when Tunnel_Route terrain is sampled).",
        "SLIDER", None, "Clear_Trees=1",
    ),
    "clear_trees_height": (
        "int", "Clear_Trees_Height", 28, 8, 64, "Earthworks", "blocks",
        "Vertical height above ground/cut cleared by Clear_Trees when no live terrain curve is sampled (28 clears giant spruce & dark oak canopies).",
        "SLIDER", None, "Clear_Trees=1",
    ),
    "clear_trees_role": (
        "int", "Clear_Trees_Role", 0, 0, 1, "Earthworks", "",
        "Heavymatic role used for Earthworks/Clear_Trees: CLEAR (vegetation/tree bots) or DIG (excavation bots).",
        "CHOICE", ["CLEAR (Vegetation/Trees)", "DIG (Excavate All)"], "Clear_Trees=1",
    ),
    "clear_trees_scope": (
        "int", "Clear_Trees_Scope", 0, 0, 2, "Earthworks", "",
        "Where Clear_Trees Heavymatics apply (keeps untouched mountain forest intact unless Entire Footprint is selected).",
        "CHOICE", ["Approaches + Dams + Portals", "+ Covered Portal Roofs", "Entire Footprint"], "Clear_Trees=1",
    ),
    "trench_surface_y": (
        "int", "Trench_Surface_Y", 14, 0, 64, "Earthworks", "blocks",
        "Target ground height above local road Y for open-approach and portal cheek cuts when no live terrain curve is sampled.",
        "SLIDER", None, None,
    ),
    "trench_slope": (
        "int", "Trench_Slope", 1, 0, 2, "Earthworks", "",
        "Hillside cut slope steepness for Approach_Trench (Natural 3:2 removes harsh vertical stone stairs).",
        "CHOICE", ["Steep (1:1)", "Natural (3:2)", "Gentle (2:1)"], "Approach_Trench=1",
    ),
    "trench_bench": (
        "int", "Trench_Bench", 1, 0, 6, "Earthworks", "blocks",
        "Flat margin outside open approach perimeter before the hillside cut slope starts.",
        "SLIDER", None, "Approach_Trench=1",
    ),
    "embankment_depth": (
        "int", "Embankment_Depth", 0, 0, 24, "Earthworks", "blocks",
        "Extend hollow 1:1 dirt + stone_brick-backed embankments below open approaches over valleys or water.",
        "SLIDER", None, None,
    ),
    # Preview
    "draft": (
        "int", "Layout_Only", 0, 0, 1, "Preview", "",
        "Fast draft preview showing road pavement, markings, and curbs only (skips shell, portals, earthworks, and lights).",
        "TOGGLE", None, None,
    ),
}

# key -> (label, default_block_state, folder, tooltip)
BLOCK_CONTROLS = {
    "pavement": ("Pavement", "minecraft:basalt[axis=y]", "Materials", "Primary driving lane and emergency shoulder pavement."),
    "marking": ("Marking_Block", "minecraft:white_concrete_powder", "Materials", "Solid edge lines and 4/4 dashed lane dividers."),
    "subbase": ("Subbase_Block", "minecraft:stone_bricks", "Materials", "Roadbed subbase at Y-1 and embankment structural backing."),
    "lining": ("Lining_Block", "minecraft:smooth_stone", "Materials", "Vault arch lining, walkways, structural ribs, portal headwalls, and fence posts."),
    "wall": ("Wall_Block", "minecraft:stone_bricks", "Materials", "Low-tunnel outer side walls, twin-bore core masonry, and retaining walls."),
    "verge": ("Verge_Block", "minecraft:dirt", "Materials", "Open-approach median and outer verge surface block."),
    "cover_block": ("Cover_Block", "minecraft:grass_block", "Materials", "Top turf/surface block of the cut-and-cover tunnel earth mound."),
    "curb": ("Curb_Block", "minecraft:stone_brick_stairs", "Materials", "Recessed road curb stairs separating traffic lanes from walkways/verges."),
    "corbel": ("Corbel_Block", "minecraft:cobblestone_stairs", "Materials", "Inverted haunch and cornice stairs inside vaults, ribs, and portal brows."),
    "slab": ("Slab_Block", "minecraft:smooth_stone_slab", "Materials", "Top-half ceiling slabs lining the tunnel crown."),
    "guardrail": ("Guardrail_Block", "minecraft:stone_brick_wall", "Materials", "Connected guardrails along open-approach curbs."),
}
