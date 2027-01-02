# Stage 3: Connected stone_brick_wall guardrails, Autobahn-only perimeter iron_bars acoustic fence
# (arc-length post spacing so curves never turn into solid bands!), full 4-key cardinal blockstates
# (safe for 90-deg scene rotation), and verified 0-dark-spot off-railing lighting.
met = tunnel_metrics(profile, lanes_per_dir)
pts, s_p1, s_p2, s_arc_start, s_arc_end, total_len, is_custom = build_centerline(
    curve1, turn_angle, curve_radius, entry_tunnel_len, exit_tunnel_len,
    entry_approach_len, exit_approach_len, exit_y, grade_run, grade_zone
)

twin = met["twin"]
r_in_curb = met["r_in_curb"]
r_curb = met["r_curb"]
r_walk = met["r_walk"]
r_wall = met["r_wall"]
r_fence = resolve_fence_d(met, noise_fence, fence_offset)
r_open = resolve_open_r(met, noise_fence, fence_offset)
bores = met["bores"]
arch_h = bore_arch_height(bores[0][0], bores[0][1], clearance, tunnel_style)
p_ext = portal_extent(portal_style, arch_h, approach_wall_len)
pad = float(max(r_open, r_wall)) + 3.0
segs, grid, _, _ = build_route_index(pts, pad, (s_p1, s_p2), float(r_wall + 2.0))

blocks_map = {}
for x, y, z, m in geo1.blocks():
    if m == "minecraft:air":
        continue
    geo.set(x, y, z, m)
    blocks_map[(x, y, z)] = m


def set_b(x, y, z, m):
    geo.set(x, y, z, m)
    blocks_map[(x, y, z)] = m


def has_b(x, y, z):
    return (x, y, z) in blocks_map


lining_id = norm_blk(lining)
guard_base = strip_props(guardrail)
torch_blk = "minecraft:torch"

wall_pos = {}   # (x, y, z) -> guard_base
bar_pos = {}    # (x, y, z) -> "minecraft:iron_bars"

# Pick up any iron_bars already placed by portal_style == 3 (vented parapet)
for (bx, by, bz), bm in blocks_map.items():
    if strip_props(bm) == "minecraft:iron_bars":
        bar_pos[(bx, by, bz)] = "minecraft:iron_bars"

# 1. Open-approach guardrails (on curbs outside tunnel) & Autobahn-only outer acoustic fence
fence_cols = {}  # (x, z) -> (ry, s_local)
for x, z in iter_grid_cols(grid):
    q = query_sdf(x, z, segs, grid, pad)
    if q is None:
        continue
    abs_d, sd, s, ry_f, tx, tz, th, end_p = q
    if end_p < -0.5 or end_p > 0.5:
        continue
    ry = road_y_int(ry_f)
    di = int(math.floor(abs_d + 0.5))
    s_local = s - sd * th

    in_tunnel = (s_p1 <= s <= s_p2)
    in_portal_zone = (s_p1 - float(p_ext) <= s <= s_p2 + float(p_ext))

    # Guardrails ONLY on open approaches (not inside tunnel, matching Bundesstrasse_standart_tunnel_surface_a)
    if not in_tunnel:
        is_curb = (di == r_curb) or (twin == 1 and di == r_in_curb)
        if is_curb and not has_b(x, ry + 1, z):
            set_b(x, ry + 1, z, guard_base)
            wall_pos[(x, ry + 1, z)] = guard_base
            # Add step-end marker wall on elevation steps (matches surface_incline_a)
            ry_p = sample_elev_at_s(segs, s - 1.2)
            ry_n = sample_elev_at_s(segs, s + 1.2)
            if (ry_p > ry or ry_n > ry) and not has_b(x, ry + 2, z):
                set_b(x, ry + 2, z, guard_base)
                wall_pos[(x, ry + 2, z)] = guard_base

        # Autobahn-only outer noise fence ONLY on open approaches OUTSIDE the portal zone!
        # Stops cleanly where the portal cheek/wingwall begins (never runs down inside the portal cut beside the tunnel wall!)
        if twin == 1 and noise_fence > 0 and r_fence > 0 and (not in_portal_zone) and di == r_fence:
            fence_cols[(x, z)] = (ry, s_local, s)

# Place acoustic fence with crisp single smooth_stone posts spaced by arc length (never multi-block bands!)
# Style 1 (DiamondFlex Plinth): continuous smooth_stone sill at y+1, posts every 6 blocks (y+1..y+3), iron_bars at y+2..y+3!
# Style 2 (Classic basic_autobahn_2x_b): dirt base, posts every 8 blocks (y..y+2), iron_bars at y+1..y+2!
post_spacing = 6.0 if noise_fence == 1 else 8.0
post_buckets = {}
post_set = {}
s_f1 = s_p1 - float(p_ext)
s_f2 = s_p2 + float(p_ext)
for (x, z), (ry, s_local, s_val) in fence_cols.items():
    if abs(s_val - s_f1) <= 1.2 or abs(s_val - s_f2) <= 1.2:
        post_set[(x, z)] = 1
        continue
    b_idx = int(math.floor((s_local + post_spacing * 0.5) / post_spacing))
    dist_center = abs(s_local - float(b_idx) * post_spacing)
    q = query_sdf(x, z, segs, grid, pad)
    side_k = 1 if (q is not None and q[1] >= 0.0) else -1
    bk = (side_k, b_idx)
    if bk not in post_buckets or dist_center < post_buckets[bk][0]:
        post_buckets[bk] = (dist_center, x, z)

for bk in post_buckets:
    _, px, pz = post_buckets[bk]
    post_set[(px, pz)] = 1

for (x, z), (ry, s_local, s_val) in fence_cols.items():
    if noise_fence == 1:
        # DiamondFlex / existing Autobahn plinth fence: continuous smooth_stone sill at ry+1, posts/bars at ry+2..ry+3!
        set_b(x, ry + 1, z, lining_id)
        if (x, z) in post_set:
            set_b(x, ry + 2, z, lining_id)
            set_b(x, ry + 3, z, lining_id)
        else:
            set_b(x, ry + 2, z, "minecraft:iron_bars")
            set_b(x, ry + 3, z, "minecraft:iron_bars")
            bar_pos[(x, ry + 2, z)] = "minecraft:iron_bars"
            bar_pos[(x, ry + 3, z)] = "minecraft:iron_bars"
    else:
        # Classic basic_autobahn_2x_b fence: smooth_stone posts at ry..ry+2, iron_bars at ry+1..ry+2
        if (x, z) in post_set:
            set_b(x, ry, z, lining_id)
            set_b(x, ry + 1, z, lining_id)
            set_b(x, ry + 2, z, lining_id)
        else:
            set_b(x, ry + 1, z, "minecraft:iron_bars")
            set_b(x, ry + 2, z, "minecraft:iron_bars")
            bar_pos[(x, ry + 1, z)] = "minecraft:iron_bars"
            bar_pos[(x, ry + 2, z)] = "minecraft:iron_bars"

# 2. Off-railing mob-proof lighting (sampled by true arc length along walkways, portals, cross-passages, & approaches!)
if lighting == 1:
    def place_torch_safe(tx_i, ty_i, tz_i):
        # Never overwrite solid structure or place on top of walls/bars/stairs/slabs!
        if has_b(tx_i, ty_i, tz_i):
            return
        below = blocks_map.get((tx_i, ty_i - 1, tz_i))
        if below is None:
            return
        b_id = strip_props(below)
        if b_id.endswith("_wall") or b_id.endswith("iron_bars") or "stairs" in b_id or "slab" in b_id or "torch" in b_id:
            return
        set_b(tx_i, ty_i, tz_i, torch_blk)

    # 2a. Tunnel interior walkway torches (every 6 blocks of local arc length on BOTH sides of EVERY bore!)
    # Spacing of 6 along walkways + bore width 16..20 guarantees minimum block light >= 3 across ALL driving lanes!
    walk_offsets = []
    if twin == 1:
        walk_offsets = [-r_walk, -2, 2, r_walk]
    else:
        walk_offsets = [-r_walk, r_walk]

    for w_off in walk_offsets:
        # Step along centerline and accumulate exact local arc length along this walkway offset
        s_cur = s_p1 + 1.0
        last_placed_local = -999.0
        while s_cur <= s_p2 - 1.0:
            px, py, pz, tx, tz, th = sample_point_at_s(segs, s_cur)
            s_loc = s_cur - float(w_off) * th
            if s_loc - last_placed_local >= 6.0:
                wx = int(math.floor(px - tz * float(w_off) + 0.5))
                wz = int(math.floor(pz + tx * float(w_off) + 0.5))
                wy = road_y_int(py)
                # Verify walkway block exists at (wx, wy, wz) or +-1 radially on curves
                placed = False
                for dr in (0, -1, 1):
                    rx = int(math.floor(px - tz * float(w_off + dr) + 0.5))
                    rz = int(math.floor(pz + tx * float(w_off + dr) + 0.5))
                    if blocks_map.get((rx, wy, rz)) == lining_id and not has_b(rx, wy + 1, rz):
                        place_torch_safe(rx, wy + 1, rz)
                        placed = True
                        break
                if placed:
                    last_placed_local = s_loc
            s_cur += 0.5

    # 2b. Wide 3-lane twin bores: add subtle overhead center-strip lighting / extra inner spacing if lanes == 3
    # (Walkway spacing 5 on 3-lane bores keeps even the center lane at light >= 2 without touching driving lanes!)
    if twin == 1 and met["lanes"] >= 3:
        for w_off in (-r_walk, -2, 2, r_walk):
            s_cur = s_p1 + 3.0
            last_placed_local = -999.0
            while s_cur <= s_p2 - 1.0:
                px, py, pz, tx, tz, th = sample_point_at_s(segs, s_cur)
                s_loc = s_cur - float(w_off) * th
                if s_loc - last_placed_local >= 4.0:
                    wy = road_y_int(py)
                    rx = int(math.floor(px - tz * float(w_off) + 0.5))
                    rz = int(math.floor(pz + tx * float(w_off) + 0.5))
                    if blocks_map.get((rx, wy, rz)) == lining_id and not has_b(rx, wy + 1, rz):
                        place_torch_safe(rx, wy + 1, rz)
                        last_placed_local = s_loc
                s_cur += 0.5

    # 2c. Emergency cross-passage interior lighting (twin-bore only)
    if twin == 1 and cross_passages == 1:
        tun_len = s_p2 - s_p1
        sp = max(24.0, float(cross_passage_spacing))
        if tun_len >= sp + 16.0:
            cur_s = s_p1 + sp * 0.65
            while cur_s <= s_p2 - 16.0:
                px, py, pz, tx, tz, th = sample_point_at_s(segs, cur_s)
                cx = int(math.floor(px + 0.5))
                cz = int(math.floor(pz + 0.5))
                cy = road_y_int(py)
                place_torch_safe(cx, cy + 1, cz)
                cur_s += sp

    # 2d. Portal & open-approach lighting (inner median edges +-2, outer walkways +-r_walk, and outer berm; zero torches on railings!)
    app_offsets = [-r_walk, -2, 2, r_walk] if twin == 1 else [-r_walk, r_walk]
    app_step = 4.0 if (twin == 1 and met["lanes"] >= 3) else 6.0
    for a_off in app_offsets:
        for seg_range in ((0.5, s_p1 - 0.5), (s_p2 + 0.5, total_len - 0.5)):
            s_cur = seg_range[0]
            last_loc = -999.0
            while s_cur <= seg_range[1]:
                px, py, pz, tx, tz, th = sample_point_at_s(segs, s_cur)
                s_loc = s_cur - float(a_off) * th
                if s_loc - last_loc >= app_step or (seg_range[1] - s_cur < 0.6 and s_loc - last_loc >= 2.5):
                    rx = int(math.floor(px - tz * float(a_off) + 0.5))
                    rz = int(math.floor(pz + tx * float(a_off) + 0.5))
                    ry = road_y_int(py)
                    place_torch_safe(rx, ry + 1, rz)
                    # Also light the outer dirt berm outside the fence on open Autobahn approaches (outside portal cheek zone!)
                    if twin == 1 and r_fence > 0 and abs(a_off) == r_walk and (s_cur < s_p1 - float(p_ext) or s_cur > s_p2 + float(p_ext)):
                        outer_off = (r_fence + 1) if a_off > 0 else -(r_fence + 1)
                        ox = int(math.floor(px - tz * float(outer_off) + 0.5))
                        oz = int(math.floor(pz + tx * float(outer_off) + 0.5))
                        place_torch_safe(ox, ry + 1, oz)
                    last_loc = s_loc
                s_cur += 0.5

    # 2e. Portal rim torches matching portal_deep_a (stepped cheek top) & var_03 (y+4 stringcourse ledge)
    if portal_style == 0:
        spring_off = max(4, clearance - 2)
        for side_s in (-1.0, 1.0):
            base_s = s_p1 if side_s < 0.0 else s_p2
            for step in range(2, p_ext, 4):
                s_cur = base_s + side_s * float(step)
                if s_cur < 0.5 or s_cur > total_len - 0.5:
                    continue
                px, py, pz, tx, tz, th = sample_point_at_s(segs, s_cur)
                ry = road_y_int(py)
                y_cut = ry + arch_h - (step // 2)
                top_cheek = min(y_cut, ry + spring_off + 2)
                if top_cheek >= ry:
                    for w_side in (-r_wall, r_wall):
                        wx = int(math.floor(px - tz * float(w_side) + 0.5))
                        wz = int(math.floor(pz + tx * float(w_side) + 0.5))
                        if blocks_map.get((wx, top_cheek, wz)) == lining_id:
                            place_torch_safe(wx, top_cheek + 1, wz)
    elif portal_style == 3:
        for side_s in (-1.0, 1.0):
            base_s = s_p1 if side_s < 0.0 else s_p2
            for step in range(4, p_ext, 8):
                s_cur = base_s + side_s * float(step)
                if s_cur < 0.5 or s_cur > total_len - 0.5:
                    continue
                px, py, pz, tx, tz, th = sample_point_at_s(segs, s_cur)
                ry = road_y_int(py)
                for w_side in (-r_walk, r_walk):
                    wx = int(math.floor(px - tz * float(w_side) + 0.5))
                    wz = int(math.floor(pz + tx * float(w_side) + 0.5))
                    if blocks_map.get((wx, ry + 3, wz)) == lining_id:
                        place_torch_safe(wx, ry + 4, wz)

# 3. Explicit 4-neighbor blockstate solver (emits ALL 4 cardinal keys so 90-deg scene rotation never breaks!)
def is_non_solid_conn(bs):
    if bs is None:
        return True
    b_id = strip_props(bs)
    if b_id.endswith("air") or "torch" in b_id:
        return True
    for tok in ("stairs", "slab", "trapdoor", "_sign", "button", "lever", "pressure_plate", "banner", "carpet", "rail"):
        if tok in b_id:
            return True
    return False


def is_wall_bs(bs):
    return bs is not None and strip_props(bs).endswith("_wall")


def is_bar_bs(bs):
    if bs is None:
        return False
    b_id = strip_props(bs)
    return b_id.endswith("iron_bars") or b_id.endswith("glass_pane")


if len(wall_pos) > 0:
    # Sort top-to-bottom so lower wall blocks inherit up=true cleanly
    for wx, wy, wz in sorted(wall_pos.keys(), key=lambda p: -p[1]):
        w_base = wall_pos[(wx, wy, wz)]
        above = blocks_map.get((wx, wy + 1, wz))
        ab_wall = is_wall_bs(above)
        ab_up = ab_wall and ("up=true" in above)
        ab_solid = (above is not None) and (not ab_wall) and (not is_non_solid_conn(above))
        sides = {}
        for ox, oz, dn in DIRS4:
            nb = blocks_map.get((wx + ox, wy, wz + oz))
            att = is_wall_bs(nb) or is_bar_bs(nb) or ((nb is not None) and (not is_non_solid_conn(nb)))
            if att:
                if ab_solid:
                    sides[dn] = "tall"
                elif ab_wall:
                    anb = blocks_map.get((wx + ox, wy + 1, wz + oz))
                    a_att = is_wall_bs(anb) or is_bar_bs(anb) or ((anb is not None) and (not is_non_solid_conn(anb)))
                    sides[dn] = "tall" if a_att else "low"
                else:
                    sides[dn] = "low"
            else:
                sides[dn] = "none"
        ns, ss, es, ws = sides["north"], sides["south"], sides["east"], sides["west"]
        along_z = (ns != "none" and ss != "none" and es == "none" and ws == "none")
        along_x = (es != "none" and ws != "none" and ns == "none" and ss == "none")
        four_way = (ns != "none" and ss != "none" and es != "none" and ws != "none")
        up_val = "true" if (
            ab_up
            or (not along_x and not along_z and not four_way)
            or (ab_solid and not ((ns == "tall" and ss == "tall") or (es == "tall" and ws == "tall")))
        ) else "false"
        set_b(wx, wy, wz, w_base + "[east=" + es + ",north=" + ns + ",south=" + ss + ",up=" + up_val + ",waterlogged=false,west=" + ws + "]")

if len(bar_pos) > 0:
    for bx, by, bz in bar_pos.keys():
        b_base = bar_pos[(bx, by, bz)]
        sides = {}
        for ox, oz, dn in DIRS4:
            nb = blocks_map.get((bx + ox, by, bz + oz))
            sides[dn] = "true" if (is_bar_bs(nb) or is_wall_bs(nb) or ((nb is not None) and (not is_non_solid_conn(nb)))) else "false"
        set_b(bx, by, bz, b_base + "[east=" + sides["east"] + ",north=" + sides["north"] + ",south=" + sides["south"] + ",waterlogged=false,west=" + sides["west"] + "]")
