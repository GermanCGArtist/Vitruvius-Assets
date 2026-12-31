# Bridge deck edge chamfer, authentic collum-H_01 H-frame pier, continuous sculpted retaining walls, and bermed hollow 1:1 banks.
r_out_stripe, r_hwy_curb, r_hwy_verge = hwy_metrics(hwy_lanes)
r_cross_stripe, r_cross_curb = cross_metrics(cross_lanes)
w_ramp, ramp_gap, z_ramp, z_bridge, z_merge, shift_len = ramp_metrics(hwy_lanes, ramp_lanes, ramp_style)
deck_h = clearance + 3
hwy_half = hwy_half_len(hwy_lanes, cross_lanes, ramp_lanes, ramp_style, ramp_grade, taper_len, hwy_stub, clearance, sw_off, se_on, ne_off, nw_on)
z_north, z_south = cross_bounds(
    hwy_lanes, ramp_lanes, ramp_style, cross_approach, clearance,
    cross_north_y, cross_south_y, cross_north_stub, cross_south_stub
)
flare = bridge_flare(z_bridge, bridge_style)

# Copy incoming layout blocks and record road top heights
road_top = {}
road_cols = {}
ground_all = {}
for x, y, z, m in geo1.blocks():
    geo.set(x, y, z, m)
    if m == pavement or m == marking or m == subbase or "stone_brick_stairs" in m:
        if (x, z) not in road_top or y > road_top[(x, z)]:
            road_top[(x, z)] = y
        road_cols[(x, z)] = y
    if y == 0 and (m == verge or m == pavement or m == marking or m == subbase or "stone_brick_stairs" in m):
        ground_all[(x, z)] = 0

# 1. Overpass bridge deck edge rounding (flush underside chamfer under EVERY stepped edge block!)
#    Single authentic collum-H_01 pier in the central median (Z=0) — no awkward outer piers buried in embankment slopes!
pier_zs = [0]

pier_span_z = {}
for zp in pier_zs:
    for dz in [-1, 0, 1]:
        pier_span_z[zp + dz] = 1

for z in range(-z_bridge, z_bridge + 1):
    a = abs(z)
    at_pier = (z in pier_span_z)
    rx = bridge_curb_x(z, r_cross_curb, z_bridge, bridge_style)
    rx_next = bridge_curb_x(z + (1 if z >= 0 else -1), r_cross_curb, z_bridge, bridge_style) if (bridge_style == 1 and a < z_bridge) else (r_cross_curb + flare if bridge_style == 1 else rx)
    rx_outer = max(rx, rx_next)
    for sx in [-1, 1]:
        # Fill solid deck backing under any stepped arc cells, and chamfer the outermost edge cleanly
        for bx in range(r_cross_curb, rx_outer):
            geo.set(sx * bx, deck_h - 2, z, deck)
        ex = sx * rx_outer
        if at_pier:
            geo.set(ex, deck_h - 2, z, deck)
        else:
            geo.set(ex, deck_h - 2, z, lip_stair("west" if sx > 0 else "east"))
        geo.set(sx * (r_cross_curb - 1), deck_h - 2, z, deck)

# 2. Authentic H-Frame bridge pier (collum-H_01 / ov_h_frame from highway_assets.py):
#    - Chamfered 3-thick cap beam at Y = deck_h - 2 (tapered 1 block shorter on Z=zp+-1)
#    - Twin octagonal '+' cross-shaped columns (5-block cross footprint) with NO awkward mid-bar
#    - Flared square footings at ground level (fits cleanly inside 5-block median |Z| <= 2!)
hs = max(4, r_cross_curb - 1)
legs = [-(hs - 1), hs - 1]
for zp in pier_zs:
    # Chamfered cap beam at Y = deck_h - 2
    for dz in [-1, 0, 1]:
        x_lo = -hs + (1 if dz != 0 else 0)
        x_hi = hs - (1 if dz != 0 else 0)
        for x in range(x_lo, x_hi + 1):
            geo.set(x, deck_h - 2, zp + dz, deck)
    # Twin octagonal '+' columns running cleanly from footing to cap beam
    for lx in legs:
        for dx, dz in [(0, -1), (0, 0), (0, 1), (-1, 0), (1, 0)]:
            px = lx + dx
            pz = zp + dz
            for y in range(-1, deck_h - 2):
                geo.set(px, y, pz, deck)
        # Square 3x3 base footing plinth at Y=-1..0 (fits inside median |Z| <= 2)
        for dx in [-1, 0, 1]:
            for dz in [-1, 0, 1]:
                geo.set(lx + dx, -1, zp + dz, subbase)
                geo.set(lx + dx, 0, zp + dz, deck)

# 3. Continuous sculpted retaining wall & bridge abutments (runs seamlessly right through under the bridge!)
quads = [
    (-1, 1, sw_off),
    (1, 1, se_on),
    (1, -1, ne_off),
    (-1, -1, nw_on),
]
cracked = "minecraft:cracked_stone_bricks"
if ramp_style == 0:
    z_wall = z_ramp - w_ramp
    z_rib = z_wall - 1
    # First: continuous sculpted wall under the bridge itself (|X| <= r_cross_curb, full height deck_h)
    for sz in [-1, 1]:
        zw = sz * z_wall
        zr = sz * z_rib
        for x in range(-r_cross_curb, r_cross_curb + 1):
            is_rib = (abs(x) % 8 == 0 or abs(x) == r_cross_curb)
            # Full-height abutment bearing wall at z_wall
            for y in range(-1, deck_h):
                m = deck if (y >= deck_h - 2) else (cracked if ((x + y * 3) % 11 == 0 and y > 0) else subbase)
                geo.set(x, y, zw, m)
            # Matching pilaster ribs + Y=3 stringcourse ledge + bay torches right through under the bridge!
            if is_rib:
                for y in range(0, deck_h - 1):
                    geo.set(x, y, zr, deck)
            else:
                geo.set(x, 0, zr, subbase)
                geo.set(x, 3, zr, deck)
                if lighting == 1 and abs(x) % 8 == 4:
                    geo.set(x, 4, zr, "minecraft:torch")
    # Second: continue the exact same sculpted retaining wall along all 4 climbing ramps (NO awkward top stair row!)
    for sx, sz, off in quads:
        _, x_crest, x_foot, _, _, _ = quad_stations(
            hwy_lanes, cross_lanes, ramp_lanes, ramp_style, ramp_grade, taper_len, clearance, off
        )
        for a in range(r_cross_curb + 1, x_foot + 1):
            h, _ = ramp_profile(a, hwy_lanes, cross_lanes, ramp_lanes, ramp_style, ramp_grade, taper_len, clearance, off)
            x = sx * a
            zw = sz * z_wall
            zr = sz * z_rib
            is_rib = (a % 8 == 0)
            for y in range(-1, h):
                m = deck if (y == h - 1 and h >= 2) else (cracked if ((a + y * 3) % 11 == 0 and y > 0) else subbase)
                geo.set(x, y, zw, m)
            if h >= 3:
                if is_rib:
                    # Clean vertical smooth_stone buttress pilaster flush up to coping
                    for y in range(0, h):
                        geo.set(x, y, zr, deck)
                else:
                    geo.set(x, 0, zr, subbase)
                    if h >= 5:
                        geo.set(x, 3, zr, deck)
                        if lighting == 1 and a % 8 == 4:
                            geo.set(x, 4, zr, "minecraft:torch")
else:
    # Sloped Embankment mode: solid smooth_stone bridge bearing seat at |Z| == z_bridge + 1,
    # while the 1:1 stepped dirt embankment rises smoothly right underneath the outer ends of the bridge!
    for sz in [-1, 1]:
        az = sz * (z_bridge + 1)
        for x in range(-(r_cross_curb + flare), r_cross_curb + flare + 1):
            for y in range(deck_h - 2, deck_h):
                geo.set(x, y, az, deck)

# 4. Bermed Hollow 1:1 Embankments (flat dam_berm + 1 outside railings, then 1:1 stepped dirt + stone-brick backing)
forbidden = {}
for x in range(-hwy_half - 2, hwy_half + 3):
    z_forb = (z_ramp - w_ramp) if ramp_style == 0 else r_hwy_curb
    for z in range(-z_forb, z_forb + 1):
        forbidden[(x, z)] = 1
# In Tight Urban mode, keep the entire bridge bay open; in Sloped Embankment mode, only keep the highway bay open
# so the 1:1 stepped dirt slope wraps smoothly right underneath the outer bridge ends up to the bearing seat!
if ramp_style == 0:
    for z in range(-z_bridge, z_bridge + 1):
        rx = max(
            bridge_curb_x(z, r_cross_curb, z_bridge, bridge_style),
            bridge_curb_x(z + (1 if z >= 0 else -1), r_cross_curb, z_bridge, bridge_style) if (bridge_style == 1 and abs(z) < z_bridge) else r_cross_curb,
        )
        for x in range(-rx, rx + 1):
            forbidden[(x, z)] = 1

seed_cols = {}
for col in road_top:
    x, z = col
    h = road_top[col]
    if h <= 0:
        continue
    if abs(z) <= z_bridge:
        rx_s = max(
            bridge_curb_x(z, r_cross_curb, z_bridge, bridge_style),
            bridge_curb_x(z + (1 if z >= 0 else -1), r_cross_curb, z_bridge, bridge_style) if (bridge_style == 1 and abs(z) < z_bridge) else (r_cross_curb + flare if bridge_style == 1 else r_cross_curb),
        )
        if abs(x) <= rx_s:
            continue
    seed_cols[col] = h

# Expand flat berm (dam_berm + 1 blocks wide at exact road height h on the OUTER fenced side;
# on the highway-facing INNER side in Sloped Embankment mode, start the 1:1 slope directly from the inner curb
# so the slope always lands cleanly at Y=0 without clipping into a vertical wall!)
berm_h = {}
frontier = dict(seed_cols)
for _ in range(dam_berm + 1):
    nxt = {}
    for (x, z), h in frontier.items():
        for dx, dz in NEAR8:
            nx, nz = x + dx, z + dz
            k = (nx, nz)
            if k in forbidden or k in seed_cols:
                continue
            if abs(nx) > hwy_half or nz < -z_north or nz > z_south:
                continue
            # Do not expand the outer fence berm inward toward the highway in Sloped Embankment mode
            if ramp_style == 1 and abs(nz) < abs(z) and abs(nz) <= z_ramp:
                continue
            if k not in berm_h or berm_h[k] < h:
                berm_h[k] = h
                nxt[k] = h
    frontier = nxt

# Propagate 1:1 stepped dirt slope outward from outer flat berm, inner ramp curbs (Embankment mode),
# AND down below Y=0 (down to -bank_depth) from the at-grade Autobahn & all embankments when bank_depth > 0!
max_h = max(deck_h, cross_north_y, cross_south_y)
min_h = -bank_depth
buckets = {}
for yy in range(min_h, max_h + 2):
    buckets[yy] = []

bank_h = {}
for col, h in seed_cols.items():
    bank_h[col] = h
    if ramp_style == 1 and h in buckets:
        buckets[h].append(col)
for col, h in berm_h.items():
    bank_h[col] = h
    if h in buckets:
        buckets[h].append(col)

# When bank_depth > 0, seed all Y=0 at-grade Autobahn & outer verge columns so they grow 1:1 hollow dams downward!
if bank_depth > 0:
    for col in ground_all:
        if col not in bank_h:
            bank_h[col] = 0
            buckets[0].append(col)

z_lo_lim = -(z_north + bank_depth)
z_hi_lim = z_south + bank_depth

for cur_h in range(max_h, min_h, -1):
    next_h = cur_h - 1
    for x, z in buckets[cur_h]:
        for dx, dz in NEAR8:
            nx = x + dx
            nz = z + dz
            k = (nx, nz)
            if k in forbidden or k in seed_cols or k in berm_h:
                continue
            if next_h >= 0 and k in ground_all:
                continue
            if abs(nx) > hwy_half or nz < z_lo_lim or nz > z_hi_lim:
                continue
            if k not in bank_h or bank_h[k] < next_h:
                bank_h[k] = next_h
                if next_h > min_h:
                    buckets[next_h].append(k)

for col in bank_h:
    if col in seed_cols or col in ground_all:
        continue
    x, z = col
    sh = bank_h[col]
    if col in road_cols and road_cols[col] == 0:
        continue
    # Clip below-zero bank extension cleanly against loaded solid terrain/lakebed (with 1-block embed)
    if sh < 0 and terrain.has_data and terrain.loaded(x, z):
        g = terrain.solid_y(x, z)
        if g is not None and sh < g - 1:
            continue
    # In Sloped Embankment mode, never let the dirt slope poke above the bridge deck soffit (deck_h - 2)
    if ramp_style == 1 and abs(z) <= z_bridge and abs(x) <= bridge_curb_x(z, r_cross_curb, z_bridge, bridge_style) + 1:
        sh = min(sh, deck_h - 2)
    geo.set(x, sh, z, verge)
    geo.set(x, sh - 1, z, subbase)
    min_nb = sh
    for dx, dz, _ in DIRS4:
        nb = (x + dx, z + dz)
        nh = bank_h.get(nb, min_h - 1)
        if nh < min_nb:
            min_nb = nh
    if min_nb < sh - 1:
        lo_y = max(min_h, min_nb)
        for y in range(lo_y, sh - 1):
            geo.set(x, y, z, subbase)
    if sh >= 2 and bank_depth == 0:
        geo.set(x, -1, z, subbase)

if bank_depth == 0:
    for col in seed_cols:
        x, z = col
        h = seed_cols[col]
        if h >= 2:
            geo.set(x, -1, z, subbase)
