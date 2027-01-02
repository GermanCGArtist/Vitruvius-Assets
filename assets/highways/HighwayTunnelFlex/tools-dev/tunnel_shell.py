# Stage 2: Curved/Straight Deep Vaulted Arch & Low Ribbed Box tunnel shells,
# twin-bore center divider + emergency cross-passages, 4 authentic grounded portal styles,
# and optional approach retaining walls & hollow 1:1 embankments.
met = tunnel_metrics(profile, lanes_per_dir)
pts, s_p1, s_p2, s_arc_start, s_arc_end, total_len, is_custom = build_centerline(
    curve1, turn_angle, curve_radius, entry_tunnel_len, exit_tunnel_len,
    entry_approach_len, exit_approach_len, exit_y, grade_run, grade_zone
)

twin = met["twin"]
r_curb = met["r_curb"]
r_walk = met["r_walk"]
r_wall = met["r_wall"]
r_open = resolve_open_r(met, noise_fence, fence_offset)
bores = met["bores"]
arch_h = bore_arch_height(bores[0][0], bores[0][1], clearance, tunnel_style)
p_ext = portal_extent(portal_style, arch_h, approach_wall_len)
emb_pad = max(14 if terrain.has_data else 0, int(embankment_depth)) + 3 if (embankment_depth > 0 or terrain.has_data) else 0
cov_slope = max(1, int(cover_slope))
cov_thick = max(1, int(cover_thickness))
cov_skirt = max(4, int(embankment_depth))
spring_off = max(4, clearance - 2)
max_back = min(22.0, max(6.0, 0.45 * (s_p2 - s_p1)))
has_portal_earth = (int(entry_portal_earth) != 0) or (int(exit_portal_earth) != 0) or (int(tunnel_cover) >= 2)
earth_depth = max(int(portal_earth_depth), int(embankment_depth))
e_slope = max(1, int(portal_earth_slope) if (int(entry_portal_earth) >= 2 or int(exit_portal_earth) >= 2) else cov_slope)
flank_pad = min(32, (arch_h + 3 + earth_depth) * e_slope + 3) if (int(entry_portal_earth) >= 2 or int(exit_portal_earth) >= 2 or int(tunnel_cover) >= 2) else 0
# Tunnel_Cover == 1 (Portal Roof Cap): tight 6-block organic feathering
# Tunnel_Cover == 2 or 3 (Hillside / Entire Mound): full sloped hillside flanks
if tunnel_cover == 1:
    cov_extra = 12 if terrain.has_data else 8
elif tunnel_cover in (2, 3):
    cov_extra = min(22, (arch_h + cov_thick + cov_skirt) * cov_slope + 2)
else:
    cov_extra = 10 if terrain.has_data else 0
trench_turf_pad = (min(28, int(trench_surface_y) * 2 + int(trench_bench) + 4) if (terrain.has_data and approach_trench == 1) else 0)
pad = float(max(r_open + emb_pad, r_open + trench_turf_pad, r_wall + 4, r_wall + cov_extra, r_wall + flank_pad))
deep_pad = float(r_wall + 2.5) if tunnel_cover != 3 else float(r_wall + max(3, cov_extra))
end_span = max(
    float(cover_length) + 6.0 if tunnel_cover in (1, 2) else 0.0,
    14.0 if has_portal_earth else 0.0,
    max_back + 2.0 if (terrain.has_data and approach_trench == 1 and tunnel_cover != 0) else 0.0,
)
cov_lo = s_p1 + end_span
cov_hi = s_p2 - end_span
if cov_hi > cov_lo + 4.0:
    segs, grid, _, _ = build_route_index(pts, pad, (cov_lo, cov_hi), deep_pad)
else:
    segs, grid, _, _ = build_route_index(pts, pad, (s_p1, s_p2), float(r_wall + max(3, cov_extra)))
has_grade = (exit_y != 0) or is_custom

# Copy incoming road surface
for x, y, z, m in geo1.blocks():
    geo.set(x, y, z, m)

lining_id = norm_blk(lining)
wall_id = norm_blk(wall)
sub_id = norm_blk(subbase)
verge_id = norm_blk(verge)
cover_id = norm_blk(cover_block)
corbel_base = strip_props(corbel)
slab_top = slab_blk(slab, "top")

# Precompute emergency cross-passage center stations along the tunnel centerline (twin-bore only)
cp_stations = []
if twin == 1 and cross_passages == 1:
    tun_len = s_p2 - s_p1
    sp = max(24.0, float(cross_passage_spacing))
    if tun_len >= sp + 16.0:
        cur_s = s_p1 + sp * 0.65
        while cur_s <= s_p2 - 16.0:
            cp_stations.append(cur_s)
            cur_s += sp

# Precompute tunnel columns & neighbor wall sealing so 45-deg curves are 100% watertight
for x, z in iter_grid_cols(grid):
    q = query_sdf(x, z, segs, grid, pad)
    if q is None:
        continue
    abs_d, sd, s, ry_f, tx, tz, th, end_p = q
    if end_p < -0.5 or end_p > 0.5:
        continue

    ry = road_y_int(ry_f)
    if has_grade:
        ry_prev = sample_elev_at_s(segs, s - 1.5)
        ry_next = sample_elev_at_s(segs, s + 1.5)
        ry_lo = min(ry, ry_prev, ry_next)
        ry_hi = max(ry, ry_prev, ry_next)
    else:
        ry_lo = ry
        ry_hi = ry
    di = int(math.floor(abs_d + 0.5))

    in_tunnel = (s_p1 <= s <= s_p2)
    s_out_signed = signed_portal_s_out(s, s_p1, s_p2)
    # Distance outside nearest portal (> 0 outside portal, <= 0 inside tunnel)
    if s < s_p1:
        s_out = s_p1 - s
        out_tx, out_tz = -tx, -tz
    elif s > s_p2:
        s_out = s - s_p2
        out_tx, out_tz = tx, tz
    else:
        s_out = 0.0
        out_tx, out_tz = tx, tz

    # ------------------------------------------------------------------
    # A. MAIN TUNNEL BODY (s_p1 <= s <= s_p2)
    # ------------------------------------------------------------------
    if in_tunnel:
        # 1. Twin-bore solid center divider core (d in [-1.5, +1.5])
        if twin == 1 and abs_d <= 1.55:
            # Check if inside an arched emergency cross-passage
            in_cp = False
            cp_dist = 999.0
            for cs in cp_stations:
                cd = abs(s - cs)
                if cd < cp_dist:
                    cp_dist = cd
                if cd <= 1.45:
                    in_cp = True
            # Center core joins the inner spring walls cleanly at the vault saddle (never shoots above arches!)
            spring_off = max(4, clearance - 2)
            core_top = ry_hi + (spring_off + 2 if tunnel_style == 0 else (arch_h + 1))
            if in_cp:
                # Floor at ry, 3-wide x 3-tall pedestrian arch framed in smooth_stone!
                geo.set(x, ry - 1, z, sub_id)
                geo.set(x, ry, z, lining_id)
                # Clear y+1..y+3 for passage, seal above y+4..core_top
                for yy in range(ry + 1, ry + 4):
                    if geo.has(x, yy, z):
                        geo.set(x, yy, z, "minecraft:air")
                geo.set(x, ry + 4, z, lining_id)
                for yy in range(ry + 5, core_top + 1):
                    geo.set(x, yy, z, wall_id if tunnel_style == 1 else lining_id)
            else:
                # Solid core wall (frame smooth_stone jambs adjacent to cross-passages)
                is_jamb = (cp_dist <= 2.55)
                mat_core = lining_id if (tunnel_style == 0 or is_jamb) else wall_id
                for yy in range(ry_lo, core_top + 1):
                    geo.set(x, yy, z, mat_core)
                if tunnel_style == 1:
                    geo.set(x, ry_hi + arch_h, z, lining_id)
            # Optional artificial earth cover across twin-bore center saddle (strictly behind s_p1/s_p2, only when Tunnel_Cover != Off)
            if tunnel_cover != 0:
                dist_portal_in = min(s - s_p1, s_p2 - s)
                g_here = live_solid_y(x, z)
                n_edge = (noise(x, 17, z, 18, 99, 2) - 0.5) * 4.0
                if tunnel_cover == 3 or dist_portal_in <= float(cover_length) + n_edge:
                    n_h = int(round((noise(x, 0, z, 14, 42, 2) - 0.5) * 2.2))
                    mound_y = ry_hi + arch_h + cov_thick + n_h
                    if dist_portal_in < 5.0:
                        mound_y = min(mound_y, ry_hi + arch_h + max(1, int(math.floor(dist_portal_in * 0.5)) + 1))
                    if tunnel_cover in (1, 2) and dist_portal_in > float(cover_length) + n_edge - 8.0:
                        mound_y -= int(math.floor((dist_portal_in - (float(cover_length) + n_edge - 8.0)) * 0.5))
                    if mound_y > core_top:
                        if g_here is None or mound_y > g_here:
                            lo_fill = max(core_top + 1, (g_here + 1) if g_here is not None else (core_top + 1))
                            for yy in range(lo_fill, mound_y):
                                geo.set(x, yy, z, verge_id)
                            geo.set(x, mound_y, z, cover_id)
            continue

        # 2. Bore walls, vault arch / ribbed box ceiling
        bi, b_lo, b_hi = find_bore_for_d(sd, bores)
        if bi < 0:
            # Outer sealing shell (1 extra block outside outer wall guarantees 4-connected watertight curve!)
            if float(r_wall) + 0.55 < abs_d <= float(r_wall) + 1.55:
                spring_off = max(4, clearance - 2)
                spring_top = ry_hi + (spring_off if tunnel_style == 0 else (arch_h + 1))
                for yy in range(ry_lo - 1, spring_top + 1):
                    geo.set(x, yy, z, wall_id if tunnel_style == 1 else lining_id)
            # Optional artificial earth cover outside tunnel walls (strictly behind s_p1/s_p2, only when Tunnel_Cover != Off)
            if tunnel_cover != 0 and abs_d > float(r_wall) + 0.55:
                dist_portal_in = min(s - s_p1, s_p2 - s)
                g_here = live_solid_y(x, z)
                n_edge = (noise(x, 17, z, 18, 99, 2) - 0.5) * 4.0
                if tunnel_cover == 3 or dist_portal_in <= float(cover_length) + n_edge:
                    n_h = int(round((noise(x, 0, z, 14, 42, 2) - 0.5) * 2.2))
                    outside = abs_d - float(r_wall)
                    if tunnel_cover == 1:
                        if outside <= 4.5 + n_edge * 0.5:
                            crest_edge_off = max(spring_off + 2, arch_h + cov_thick - int(math.floor((float(r_wall) * 0.5) / 4.0)))
                            mound_y = ry_hi + crest_edge_off + n_h - int(math.floor(outside * 1.4))
                            if dist_portal_in < 5.0:
                                mound_y = min(mound_y, ry_hi + spring_off + 2 + int(math.floor(dist_portal_in * 0.4)) - int(math.floor(outside * 1.2)))
                            if dist_portal_in > float(cover_length) + n_edge - 8.0:
                                mound_y -= int(math.floor((dist_portal_in - (float(cover_length) + n_edge - 8.0)) * 0.5))
                            min_y_cap = max(ry_hi + spring_off, (g_here + 1) if g_here is not None else (ry_hi + spring_off))
                            if mound_y >= min_y_cap:
                                geo.set(x, mound_y, z, cover_id)
                                for yy in range(max(min_y_cap, mound_y - 2), mound_y):
                                    if not geo.has(x, yy, z):
                                        geo.set(x, yy, z, verge_id if yy == mound_y - 1 else sub_id)
                    else:
                        crest_edge_off = arch_h + cov_thick - int(math.floor((float(r_wall) * 0.5) / float(cov_slope * 2)))
                        drop_side = int(math.floor(outside / float(cov_slope)))
                        mound_y = ry_hi + crest_edge_off + n_h - drop_side
                        if tunnel_cover == 2 and dist_portal_in > float(cover_length) + n_edge - 8.0:
                            mound_y -= int(math.floor((dist_portal_in - (float(cover_length) + n_edge - 8.0)) * 0.5))
                        min_mound_y = (g_here + 1) if g_here is not None else (ry - cov_skirt)
                        if mound_y >= min_mound_y:
                            geo.set(x, mound_y, z, cover_id)
                            for yy in range(max(min_mound_y, mound_y - 3), mound_y):
                                if not geo.has(x, yy, z):
                                    geo.set(x, yy, z, verge_id if yy >= mound_y - 1 else sub_id)
            continue

        mid_b = 0.5 * float(b_lo + b_hi)
        # Outward direction relative to THIS bore's centerline!
        b_side = 1.0 if sd >= mid_b else -1.0
        b_out_nx = b_side * (-tz)
        b_out_nz = b_side * tx
        out_face = cardinal_face(b_out_nx, b_out_nz)

        # Signed inward distance from nearest bore wall (<= 0.5 -> wall edge_i == 0, guarantees zero pinholes on curves!)
        edge_f = min(sd - float(b_lo), float(b_hi) - sd)
        edge_i = max(0, int(math.floor(edge_f + 0.5)))

        # Per-bore centerline arc length for crisp 1-block structural ribs around 90-deg curves!
        s_bore = s - mid_b * th
        is_rib = (int(math.floor(s_bore)) % 8 == 7)

        if tunnel_style == 0:
            # DEEP VAULTED ARCH (faithful to Bundesstrasse_standart_tunnel_deep_a.litematic)
            roof_off = vault_roof_offset(sd, b_lo, b_hi, arch_h, 0)
            roof_y = ry_hi + roof_off
            sd_out = sd + b_side * 1.0
            n_roof_off = vault_roof_offset(sd_out, b_lo, b_hi, arch_h, 0)

            if edge_i == 0:
                # Outer wall rising cleanly from ry_lo up to spring + 1 (matches adjacent haunch base!)
                for yy in range(ry_lo, roof_y + 2):
                    geo.set(x, yy, z, lining_id)
            else:
                if roof_off > n_roof_off:
                    # Place haunch corbel at n_roof_off (flush against outward wall/ring!) and solid lining above up to roof_y
                    geo.set(x, ry_hi + n_roof_off, z, stair_blk(corbel_base, out_face, "top"))
                    for yy in range(ry_hi + n_roof_off + 1, roof_y + 1):
                        geo.set(x, yy, z, lining_id)
                else:
                    geo.set(x, roof_y, z, lining_id)
                    if roof_off == arch_h:
                        geo.set(x, roof_y - 1, z, slab_top)
        else:
            # LOW RIBBED BOX (matching Bundesstrasse_standart_tunnel_low_a.litematic)
            ceil_y = ry_hi + arch_h
            if edge_i == 0:
                for yy in range(ry_lo, ceil_y):
                    geo.set(x, yy, z, wall_id)
                geo.set(x, ceil_y, z, lining_id)
                geo.set(x, ceil_y + 1, z, lining_id)
            else:
                # Roof lining + outer cap (seals vertical grade steps cleanly!)
                for yy in range(ry + arch_h, ceil_y + 1):
                    geo.set(x, yy, z, lining_id)
                geo.set(x, ceil_y + 1, z, wall_id)
                if is_rib:
                    # Exact tunnel_low_a rib profile at X=7: smooth_stone pilaster + haunch corbels + crown slabs
                    if edge_i == 1:
                        for yy in range(ry + 1, ceil_y):
                            geo.set(x, yy, z, lining_id)
                    elif edge_i == 2:
                        geo.set(x, ceil_y - 2, z, stair_blk(corbel_base, out_face, "top"))
                        geo.set(x, ceil_y - 1, z, lining_id)
                    elif edge_i == 3:
                        geo.set(x, ceil_y - 1, z, lining_id)
                    elif edge_i == 4:
                        geo.set(x, ceil_y - 1, z, stair_blk(corbel_base, out_face, "top"))
                    else:
                        geo.set(x, ceil_y - 1, z, slab_top)
                else:
                    # Between ribs (tunnel_low_a X=0..6): corner corbel + 2 recessed top slabs
                    if edge_i == 1:
                        geo.set(x, ceil_y - 1, z, stair_blk(corbel_base, out_face, "top"))
                    elif edge_i in (2, 3):
                        geo.set(x, ceil_y - 1, z, slab_top)
        # Optional artificial earth cover over tunnel bore roof (strictly behind s_p1/s_p2, only when Tunnel_Cover != Off)
        if tunnel_cover != 0:
            dist_portal_in = min(s - s_p1, s_p2 - s)
            g_here = live_solid_y(x, z)
            roof_off_here = vault_roof_offset(sd, b_lo, b_hi, arch_h, tunnel_style)
            shell_top_here = (ry_hi + roof_off_here + (1 if edge_i == 0 else 0)) if tunnel_style == 0 else (ry_hi + arch_h + 1)
            roof_ref_here = max(spring_off + 2, roof_off_here) if tunnel_style == 0 else arch_h
            n_edge = (noise(x, 17, z, 18, 99, 2) - 0.5) * 4.0
            if tunnel_cover == 3 or dist_portal_in <= float(cover_length) + n_edge:
                n_h = int(round((noise(x, 0, z, 14, 42, 2) - 0.5) * 2.2))
                eff_sl = 2 if tunnel_cover == 1 else cov_slope
                shoulder_drop = int(math.floor(max(0.0, abs_d - float(r_wall) * 0.5) / float(eff_sl * 2)))
                mound_y = ry_hi + arch_h + cov_thick + n_h - shoulder_drop
                if dist_portal_in < 5.0:
                    mound_y = min(mound_y, ry_hi + roof_ref_here + max(1, int(math.floor(dist_portal_in * 0.5)) + 1))
                if tunnel_cover in (1, 2) and dist_portal_in > float(cover_length) + n_edge - 8.0:
                    mound_y -= int(math.floor((dist_portal_in - (float(cover_length) + n_edge - 8.0)) * 0.5))
                if mound_y > shell_top_here:
                    if g_here is None or mound_y > g_here:
                        lo_fill = max(shell_top_here + 1, (g_here + 1) if g_here is not None else (shell_top_here + 1))
                        for yy in range(lo_fill, mound_y):
                            geo.set(x, yy, z, verge_id)
                        geo.set(x, mound_y, z, cover_id)
        continue

    # ------------------------------------------------------------------
    # B. PORTAL ARCHITECTURE (0 < s_out <= p_ext)
    # ------------------------------------------------------------------
    if 0.0 < s_out <= float(p_ext) + 0.5:
        out_s_face = cardinal_face(out_tx, out_tz)

        if portal_style == 0:
            # TRUE SCULPTURAL OBLIQUE 1:2 SCARFED ARCH HOOD (clean concrete arch collar — zero grass clipping through the arch!)
            # - Full 2-block-thick concrete oblique collar wrapping continuously from outer cheeks up to crown
            # - Twin-bore center divider rises cleanly along y_cut up to arch_h - 1 (anchors both inner arches)
            # - Flush smooth_stone_slab[type=bottom] crown coping (zero floating slabs)
            # - Only in full Hillside Mound modes (tunnel_cover == 2 or 3) do organic sloped flanks wrap beside the cheeks
            spring_off = max(4, clearance - 2)
            y_cut = ry + arch_h - int(math.floor(s_out * 0.5))
            slab_bot = slab_blk(slab, "bottom")

            # 1. Twin-bore center divider pier (clean concrete — bridges flush to arch crowns at s_out <= 2.5!)
            if twin == 1 and abs_d <= 1.55:
                top_c = min(y_cut, ry + (arch_h if s_out <= 2.5 else (arch_h - 1)))
                if top_c >= ry:
                    for yy in range(ry, top_c + 1):
                        geo.set(x, yy, z, lining_id)
                continue

            # 2. Bore arch collar & outer concrete wall (100% pure crisp concrete collar!)
            bi, b_lo, b_hi = find_bore_for_d(sd, bores)
            if bi >= 0 and y_cut >= ry:
                mid_b = 0.5 * float(b_lo + b_hi)
                b_side = 1.0 if sd >= mid_b else -1.0
                out_face = cardinal_face(b_side * (-tz), b_side * tx)
                edge_f = min(sd - float(b_lo), float(b_hi) - sd)
                edge_i = max(0, int(math.floor(edge_f + 0.5)))

                roof_off = vault_roof_offset(sd, b_lo, b_hi, arch_h, 0)
                roof_y = ry + roof_off
                n_roof_off = vault_roof_offset(sd + b_side * 1.0, b_lo, b_hi, arch_h, 0)
                in_roof_off = vault_roof_offset(sd - b_side * 1.0, b_lo, b_hi, arch_h, 0)

                if edge_i == 0:
                    top_cheek = min(y_cut, ry + spring_off + 2)
                    for yy in range(ry, top_cheek + 1):
                        geo.set(x, yy, z, lining_id)
                elif roof_y <= y_cut:
                    top_ring = min(y_cut, max(roof_y, ry + in_roof_off))
                    if roof_off > n_roof_off:
                        geo.set(x, ry + n_roof_off, z, stair_blk(corbel_base, out_face, "top"))
                        for yy in range(ry + n_roof_off + 1, top_ring + 1):
                            geo.set(x, yy, z, lining_id)
                    else:
                        for yy in range(roof_y, top_ring + 1):
                            geo.set(x, yy, z, lining_id)
                        if roof_off == arch_h:
                            geo.set(x, roof_y - 1, z, slab_top)
                    if roof_off == arch_h and 1.2 <= s_out <= 2.5:
                        geo.set(x, top_ring + 1, z, slab_bot)
                elif ry + n_roof_off <= y_cut < roof_y:
                    if y_cut > ry + n_roof_off:
                        geo.set(x, ry + n_roof_off, z, stair_blk(corbel_base, out_face, "top"))
                        for yy in range(ry + n_roof_off + 1, y_cut + 1):
                            geo.set(x, yy, z, lining_id)
                    else:
                        geo.set(x, y_cut, z, lining_id)

            # 3. Outer concrete cheek backing + grounded live-terrain cut-and-fill ONLY (zero floating offline grass flaps!)
            elif abs_d > float(r_wall) + 0.55:
                top_back = min(y_cut - 1, ry + spring_off + 1)
                if abs_d <= float(r_wall) + 1.55 and y_cut >= ry + 1 and top_back >= ry:
                    for yy in range(ry, top_back + 1):
                        geo.set(x, yy, z, lining_id)
                g_here = live_solid_y(x, z)
                if g_here is not None:
                    _, cheek_cut_y, cheek_fill_y = portal_earth_spec(
                        x, z, s_out, abs_d, ry, arch_h, spring_off, p_ext, r_wall, r_open,
                        trench_bench, cov_slope, portal_style, spring_off + 2, trench_slope
                    )
                    if approach_trench == 1 and g_here >= cheek_cut_y:
                        turf_y = cheek_cut_y - 1
                        if turf_y >= ry and not geo.has(x, turf_y, z):
                            geo.set(x, turf_y, z, cover_id)
                            if turf_y - 1 >= ry and not geo.has(x, turf_y - 1, z):
                                geo.set(x, turf_y - 1, z, verge_id)
                    elif cheek_fill_y > g_here and cheek_fill_y >= ry - max(12, cov_skirt):
                        top_b = min(cheek_fill_y, cheek_cut_y - 1) if approach_trench == 1 else cheek_fill_y
                        if top_b > g_here:
                            if not geo.has(x, top_b, z):
                                geo.set(x, top_b, z, cover_id)
                            for yy in range(g_here + 1, top_b):
                                if not geo.has(x, yy, z):
                                    geo.set(x, yy, z, verge_id if yy >= top_b - 2 else sub_id)

        elif portal_style == 1:
            # CURVED CANOPY BROW (faithful to Bundesstrasse_standart_tunnel_portal_low_var_01_a.litematic)
            # Full-height stone_bricks cheeks under a curved overhanging smooth_stone canopy (8 blocks deep)
            if s_out <= 8.5:
                inset = max(0, int(math.floor((s_out - 0.5) * 0.5)))
                if twin == 1 and abs_d <= 1.55:
                    for yy in range(ry, ry + arch_h + 1):
                        geo.set(x, yy, z, lining_id if yy >= ry + arch_h else wall_id)
                else:
                    bi, b_lo, b_hi = find_bore_for_d(sd, bores)
                    if bi >= 0:
                        mid_b = 0.5 * float(b_lo + b_hi)
                        b_side = 1.0 if sd >= mid_b else -1.0
                        out_face = cardinal_face(b_side * (-tz), b_side * tx)
                        edge_f = min(sd - float(b_lo), float(b_hi) - sd)
                        edge_i = max(0, int(math.floor(edge_f + 0.5)))
                        if edge_i == 0:
                            for yy in range(ry, ry + arch_h):
                                geo.set(x, yy, z, wall_id)
                            geo.set(x, ry + arch_h, z, lining_id)
                            geo.set(x, ry + arch_h + 1, z, lining_id)
                        elif edge_i >= inset:
                            if edge_i == inset and s_out >= 1.5:
                                geo.set(x, ry + arch_h, z, stair_blk(corbel_base, out_face, "top"))
                            else:
                                geo.set(x, ry + arch_h, z, lining_id)
                            if edge_i >= inset + 1 and s_out <= 5.5:
                                geo.set(x, ry + arch_h + 1, z, lining_id)
            # Tapered wingwall continuation beyond canopy up to p_ext
            elif abs_d >= float(r_wall) - 0.55 and abs_d <= float(r_wall) + 0.55:
                step_drop = int(math.floor((s_out - 8.0) * 0.5))
                top_w = ry + arch_h - step_drop
                if top_w >= ry:
                    for yy in range(ry, top_w):
                        geo.set(x, yy, z, wall_id)
                    geo.set(x, top_w, z, lining_id)

        elif portal_style == 2:
            # STEPPED WINGWALL + HEADWALL (faithful to Bundesstrasse_standart_tunnel_portal_low_var_02_a.litematic)
            if s_out <= 2.5:
                # Thick 2-block smooth_stone headwall + raised parapet (+2 above ceiling)
                if abs_d <= float(r_wall) + 1.55:
                    if twin == 1 and abs_d <= 1.55:
                        for yy in range(ry, ry + arch_h + 3):
                            geo.set(x, yy, z, lining_id)
                    elif abs_d >= float(r_wall) - 0.55:
                        for yy in range(ry, ry + arch_h + 3):
                            geo.set(x, yy, z, lining_id if (s_out >= 1.5 or yy >= ry + arch_h) else wall_id)
                    else:
                        geo.set(x, ry + arch_h, z, lining_id)
                        geo.set(x, ry + arch_h + 1, z, lining_id)
                        geo.set(x, ry + arch_h + 2, z, lining_id)
                        if s_out >= 1.5:
                            geo.set(x, ry + arch_h - 1, z, stair_blk(corbel_base, out_s_face, "top"))
            else:
                # Grounded stepped 1:2 retaining wingwalls with buttress backing
                step_drop = int(math.floor((s_out - 2.5) * 0.5))
                top_w = ry + arch_h + 1 - step_drop
                if top_w >= ry:
                    if float(r_wall) - 0.55 <= abs_d <= float(r_wall) + 0.55:
                        for yy in range(ry, top_w):
                            geo.set(x, yy, z, wall_id)
                        geo.set(x, top_w, z, lining_id)
                    elif float(r_wall) + 0.55 < abs_d <= float(r_wall) + 1.55 and top_w >= ry + 1:
                        for yy in range(ry, top_w):
                            geo.set(x, yy, z, lining_id)

        else:
            # PARAPET OVERPASS + VENTED RETAINING TRENCH (faithful to portal_low_var_03_a + tunnel_trench_low_var_01_a!)
            is_pil = (int(math.floor(s_out)) % 8 == 0)
            side = 1.0 if sd >= 0.0 else -1.0
            out_face = cardinal_face(side * (-tz), side * tx)
            # Curved brow parapet closing across the roof for s_out <= 6
            if s_out <= 6.5:
                inset = max(0, int(math.floor(s_out)))
                if twin == 1 and abs_d <= 1.55:
                    for yy in range(ry, ry + arch_h + 2):
                        geo.set(x, yy, z, lining_id if yy >= ry + arch_h else wall_id)
                else:
                    bi, b_lo, b_hi = find_bore_for_d(sd, bores)
                    if bi >= 0:
                        edge_f = min(sd - float(b_lo), float(b_hi) - sd)
                        edge_i = max(0, int(math.floor(edge_f + 0.5)))
                        if edge_i >= inset and s_out <= 5.5:
                            geo.set(x, ry + arch_h, z, lining_id)
                            geo.set(x, ry + arch_h + 1, z, lining_id)
                            if edge_i == inset and s_out >= 1.5:
                                geo.set(x, ry + arch_h + 2, z, "minecraft:iron_bars")
            # Vented retaining walls along both outer sides (matches tunnel_trench_low_var_01_a: wall y..y+6, ledge y+3, corbel y+6, overhang y+7..y+8, rail y+9!)
            if float(r_wall) - 0.55 <= abs_d <= float(r_wall) + 0.55:
                for yy in range(ry, ry + arch_h):
                    geo.set(x, yy, z, wall_id)
                geo.set(x, ry + arch_h, z, lining_id)
                geo.set(x, ry + arch_h + 1, z, lining_id)
                if is_pil:
                    geo.set(x, ry + arch_h + 2, z, lining_id)
            elif float(r_walk) - 0.55 <= abs_d < float(r_wall) - 0.55:
                # Inner ledge / pilaster / corbel / overhang parapet on walkway line (y+3 ledge, y+6 corbel, y+7..8 parapet, y+9 iron_bars)
                if is_pil:
                    for yy in range(ry + 1, ry + arch_h):
                        geo.set(x, yy, z, lining_id)
                    geo.set(x, ry + arch_h, z, lining_id)
                    geo.set(x, ry + arch_h + 1, z, lining_id)
                    geo.set(x, ry + arch_h + 2, z, lining_id)
                else:
                    geo.set(x, ry + 3, z, lining_id)
                    geo.set(x, ry + arch_h - 1, z, stair_blk(corbel_base, out_face, "top"))
                    geo.set(x, ry + arch_h, z, lining_id)
                    geo.set(x, ry + arch_h + 1, z, lining_id)
                    geo.set(x, ry + arch_h + 2, z, "minecraft:iron_bars")

    # ------------------------------------------------------------------
    # C. HOLLOW 1:1 EMBANKMENT UNDER OPEN APPROACHES & PORTAL CHEEKS (continuous dam over valleys, zero floating flaps!)
    # ------------------------------------------------------------------
    if not in_tunnel:
        g_here = live_solid_y(x, z)
        # 1. Dress freshly excavated live-terrain hillside cut slopes with green grass on open approaches
        if s_out > float(p_ext) and g_here is not None and approach_trench == 1 and abs_d > float(r_open) + 0.55:
            _, ap_cut_y, _ = portal_earth_spec(
                x, z, s_out, abs_d, ry, arch_h, spring_off, p_ext, r_wall, r_open,
                trench_bench, cov_slope, portal_style, spring_off + 2, trench_slope
            )
            if g_here >= ap_cut_y and ap_cut_y > ry:
                turf_y = ap_cut_y - 1
                if not geo.has(x, turf_y, z):
                    geo.set(x, turf_y, z, cover_id)
                    if turf_y - 1 >= ry and not geo.has(x, turf_y - 1, z):
                        geo.set(x, turf_y - 1, z, verge_id)
        # 2. Hollow 1:1 coarse_dirt + stone_bricks embankment extending smoothly under BOTH open approaches AND portal cheeks!
        ed = int(embankment_depth)
        if g_here is not None and g_here < ry - 1:
            ed = max(ed, min(16, (ry - 1) - g_here))
        if ed > 0:
            base_r = float(r_open) if s_out > float(p_ext) else float(r_wall + 1)
            outside = abs_d - base_r
            bot = (g_here + 1) if (g_here is not None and g_here < ry) else (ry - ed)
            if outside <= 0.5:
                if abs_d >= base_r - 1.5 and bot <= ry - 2:
                    for yy in range(bot, ry - 1):
                        if not geo.has(x, yy, z):
                            geo.set(x, yy, z, sub_id)
            else:
                step = int(math.ceil(outside - 0.5))
                crest = ry - step
                if crest >= bot:
                    if not geo.has(x, crest, z):
                        geo.set(x, crest, z, "minecraft:coarse_dirt")
                    for yy in range(max(bot, crest - 3), crest):
                        if not geo.has(x, yy, z):
                            geo.set(x, yy, z, sub_id)

# ------------------------------------------------------------------
# D. TARGETED PER-PORTAL DIRT & GRASS INTEGRATION (Entry_Portal_Earth / Exit_Portal_Earth)
#    Runs strictly after concrete portals & vaults are placed (NEVER overwrites any concrete block!)
#    - Crown + Saddle Collar follows the EXACT oblique arch bevel behind the crisp 2-block concrete rim (ZERO shoulder/saddle gaps!)
#    - Flank Apron fills 100% SOLID to ry - earth_depth (ZERO hollow caves!), seats flush >= concrete cheek,
#      and smoothstep-blends seamlessly into the 1:1 open-approach dam (ZERO cliff where dam meets flank!)
# ------------------------------------------------------------------
if has_portal_earth:
    for x, z in iter_grid_cols(grid):
        q = query_sdf(x, z, segs, grid, pad)
        if q is None:
            continue
        abs_d, sd, s, ry_f, tx, tz, th, end_p = q
        if end_p < -0.5 or end_p > 0.5:
            continue
        s_out_signed = signed_portal_s_out(s, s_p1, s_p2)
        if s_out_signed < -15.0 or s_out_signed > float(p_ext) + 7.0:
            continue
        do_crown, do_flank, _ = portal_earth_flags(s, sd, s_p1, s_p2, entry_portal_earth, exit_portal_earth, tunnel_cover)
        if (not do_crown) and (not do_flank):
            continue

        ry = road_y_int(ry_f)
        ry_hi = max(ry, sample_elev_at_s(segs, s - 1.5), sample_elev_at_s(segs, s + 1.5)) if has_grade else ry
        g_here = live_solid_y(x, z)
        n_h = int(round((noise(x, 0, z, 12, 42, 2) - 0.5) * 1.4))
        n_edge = (noise(x, 17, z, 16, 99, 2) - 0.5) * 2.5

        # D1. Oblique-Hugging Crown & Twin-Bore Center Saddle Dirt/Grass Collar (+1 clean concrete setback!)
        if do_crown and abs_d <= float(r_wall) + 0.55:
            if twin == 1 and abs_d <= 1.55:
                roof_off = arch_h - 1
                shell_top = ry_hi + (arch_h if s_out_signed >= 0.0 else (spring_off + 2 if tunnel_style == 0 else (arch_h + 1)))
                s_front = 2.5 if portal_style == 0 else 0.8
            else:
                bi, b_lo, b_hi = find_bore_for_d(sd, bores)
                if bi >= 0:
                    roof_off = vault_roof_offset(sd, b_lo, b_hi, arch_h, tunnel_style)
                    shell_top = ry_hi + roof_off + (1 if tunnel_style == 1 else 0)
                    # +1 setback behind the crisp exposed concrete oblique arch rim!
                    s_front = max(0.8, float(arch_h - roof_off) * 2.0 - 1.5) if portal_style == 0 else 0.8
                else:
                    roof_off = spring_off + 2
                    shell_top = ry_hi + spring_off + 2
                    s_front = max(0.8, float(arch_h - (spring_off + 2)) * 2.0 - 1.5) if portal_style == 0 else 0.8

            if (-12.0 - n_edge) <= s_out_signed <= s_front:
                d_behind = max(0.0, s_front - s_out_signed)
                base_y = ry_hi + roof_off + 1
                hill_rise = min(2.0, max(0.0, -s_out_signed) * 0.25)
                if do_flank:
                    # On a flank-covered side: match D2's wall_crest = ry + arch_h + 1 - max(0, s_out) * 0.5 seamlessly!
                    oblique_crest = float(ry_hi + arch_h + 1) - max(0.0, s_out_signed) * 0.5
                    mound_y = int(round(max(float(base_y), oblique_crest + hill_rise))) + (n_h if d_behind > 2.5 else 0)
                else:
                    # On a non-flank side: gently hug the curved arch down to base_y at abs_d = r_wall (zero vertical cliff!)
                    center_bias = max(0.0, 1.0 - max(0.0, abs_d - float(r_wall) * 0.55) / max(1.0, float(r_wall) * 0.45))
                    oblique_crest = float(base_y) + float(max(0, arch_h - roof_off)) * center_bias
                    mound_y = int(round(oblique_crest + hill_rise)) + (n_h if d_behind > 2.5 else 0)
                mound_y = max(base_y, mound_y)
                if s_out_signed < -9.0 - n_edge:
                    mound_y -= int(math.floor((-9.0 - n_edge - s_out_signed) * 0.65))
                if mound_y > shell_top and (g_here is None or mound_y > g_here):
                    lo_f = max(shell_top + 1, (g_here + 1) if g_here is not None else (shell_top + 1))
                    for yy in range(lo_f, mound_y):
                        if not geo.has(x, yy, z):
                            geo.set(x, yy, z, verge_id)
                    if not geo.has(x, mound_y, z):
                        geo.set(x, mound_y, z, cover_id)

        # D2. Solid Grounded Portal Flank Dirt/Grass Apron — EXACT 0-block seam with top cover D1 & smooth join into 1:1 highway dam!
        if do_flank and abs_d >= float(r_wall) + 0.55 and (-14.0 - n_edge) <= s_out_signed <= float(p_ext) + 6.0:
            outside_wall = max(0.0, abs_d - float(r_wall + 1))
            if s_out_signed <= 0.0:
                wall_crest = float(ry_hi + arch_h + 1) + min(2.0, (-s_out_signed) * 0.25)
            elif s_out_signed <= float(p_ext):
                if portal_style == 0:
                    wall_crest = max(float(ry), float(ry + arch_h + 1) - s_out_signed * 0.5)
                else:
                    frac_w = max(0.0, min(1.0, (float(p_ext) - s_out_signed) / max(1.0, float(p_ext) - 2.0)))
                    wall_crest = float(ry) + float(arch_h + 1) * frac_w
            else:
                wall_crest = float(ry)

            # Raw 1:e_slope hillside apron elevation (seamless 0-step continuation off D1 at abs_d = r_wall + 1!)
            noise_w = min(1.0, max(0.0, (outside_wall - 1.5) / 2.5))
            flank_y_f = wall_crest - outside_wall / float(e_slope) + float(n_h) * noise_w
            if s_out_signed < -10.0:
                flank_y_f -= (-10.0 - s_out_signed) * 0.55

            # Seamless smoothstep join with the 1:1 open-approach dam over s_out in [p_ext - 6 .. p_ext + 6]!
            dam_out = max(0.0, abs_d - float(r_open))
            dam_y_f = float(ry) - dam_out
            if s_out_signed > float(p_ext) - 6.0:
                t_d_raw = max(0.0, min(1.0, (s_out_signed - (float(p_ext) - 6.0)) / 12.0))
                t_dam = t_d_raw * t_d_raw * (3.0 - 2.0 * t_d_raw)
                apron_y = int(round(flank_y_f * (1.0 - t_dam) + dam_y_f * t_dam))
                use_dam_mat = (t_dam > 0.65)
            else:
                apron_y = int(round(flank_y_f))
                if outside_wall <= 1.0 and s_out_signed >= -10.0:
                    apron_y = max(apron_y, int(round(wall_crest)))
                use_dam_mat = False

            bot_y = (g_here + 1) if (g_here is not None) else (ry - earth_depth)
            if apron_y >= bot_y:
                top_mat = "minecraft:coarse_dirt" if use_dam_mat else cover_id
                if not geo.has(x, apron_y, z):
                    geo.set(x, apron_y, z, top_mat)
                # Fill 100% SOLID down to bot_y (ZERO hollow caves peeking under the apron from any angle!)
                for yy in range(bot_y, apron_y):
                    if not geo.has(x, yy, z):
                        geo.set(x, yy, z, verge_id if yy >= apron_y - 2 else sub_id)
