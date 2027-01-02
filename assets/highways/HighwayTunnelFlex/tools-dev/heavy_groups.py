# Stage 4: Curved Heavymatic Earthworks/DIG (strictly interior-only inside mountain, smooth retaining-wall-respecting cuts at portals & approaches),
# CLEAR (driving headroom), Clear_Trees (dedicated mountain-safe tree clearing over dams, approaches, portal cheeks, and active Portal_Earth flanks),
# PROTECT (roadbed foundation), and disjoint primary component grouping.
met = tunnel_metrics(profile, lanes_per_dir)
pts, s_p1, s_p2, s_arc_start, s_arc_end, total_len, is_custom = build_centerline(
    curve1, turn_angle, curve_radius, entry_tunnel_len, exit_tunnel_len,
    entry_approach_len, exit_approach_len, exit_y, grade_run, grade_zone
)

twin = met["twin"]
r_wall = met["r_wall"]
r_open = resolve_open_r(met, noise_fence, fence_offset)
bores = met["bores"]
arch_h = bore_arch_height(bores[0][0], bores[0][1], clearance, tunnel_style)
p_ext = portal_extent(portal_style, arch_h, approach_wall_len)
cov_slope = max(1, int(cover_slope))
cov_thick = max(1, int(cover_thickness))
tree_role = "CLEAR" if int(clear_trees_role) == 0 else "DIG"
tree_h = max(4, int(clear_trees_height))
tree_margin = max(0, int(clear_trees_margin))
tree_floor = int(clear_trees_floor_y)
spring_off = max(4, clearance - 2)
sl_mult = 1.0 if int(trench_slope) == 0 else (1.5 if int(trench_slope) == 1 else 2.0)
earth_depth = max(int(portal_earth_depth), int(embankment_depth))
e_slope = max(1, int(portal_earth_slope) if (int(entry_portal_earth) >= 2 or int(exit_portal_earth) >= 2) else cov_slope)
has_flanks = (int(entry_portal_earth) >= 2) or (int(exit_portal_earth) >= 2) or (int(tunnel_cover) >= 2)
flank_tree_pad = min(16, (arch_h + 2) * e_slope) if has_flanks else 0

pave_id = norm_blk(pavement)
mark_id = norm_blk(marking)
sub_id = norm_blk(subbase)
verge_id = norm_blk(verge)
cover_id = norm_blk(cover_block)

# Copy incoming geometry & track road columns
road_cols = {}
for x, y, z, m in geo1.blocks():
    if m == "minecraft:air":
        continue
    geo.set(x, y, z, m)
    if m == pave_id or m == mark_id:
        col = (x, z)
        if col not in road_cols or y > road_cols[col]:
            road_cols[col] = y

# 1. Emit coalesced curved Heavymatic DIG, CLEAR, Clear_Trees, and PROTECT volumes
if heavymatics == 1 and draft == 0:
    rows = {}

    def add_row(role, reg_name, lo, hi, x, z):
        if lo > hi:
            return
        key = (role, reg_name, lo, hi, z)
        if key not in rows:
            rows[key] = []
        rows[key].append(x)

    # 1a. Roadbed foundation PROTECT (Y-1) and driving headroom CLEAR (Y+1 .. Y+clearance)
    for (x, z), ry in road_cols.items():
        add_row("PROTECT", "Earthworks/PROTECT", ry - 1, ry - 1, x, z)
        add_row("CLEAR", "Earthworks/CLEAR", ry + 1, ry + clearance, x, z)

    # 1b. Curved mountain tunnel interior + smooth portal/approach cuts + mountain-safe Clear_Trees
    max_trench_flare = (int(math.ceil(float(max(0, int(trench_surface_y))) * sl_mult)) + int(trench_bench) + 4) if approach_trench == 1 else 2
    max_dam_tree = (max(14 if terrain.has_data else 0, int(embankment_depth), max(0, -tree_floor)) + tree_margin + 2) if clear_trees == 1 else 0
    pad = float(max(r_open, r_wall) + min(30, max(max_trench_flare, max_dam_tree)))
    tun_pad = float(r_wall + 6.0) if (clear_trees == 1 and terrain.has_data and clear_trees_scope >= 1) else float(r_wall + 2.0)
    segs, grid, _, _ = build_route_index(pts, pad, (s_p1, s_p2), tun_pad)
    has_grade = (exit_y != 0) or is_custom

    for x, z in iter_grid_cols(grid):
        q = query_sdf(x, z, segs, grid, pad)
        if q is None:
            continue
        abs_d, sd, s, ry_f, tx, tz, th, end_p = q
        # Keep external entry and exit port ends open (never seal ends with orange end-walls!)
        if end_p < -0.5 or end_p > 0.5:
            continue
        ry = road_y_int(ry_f)
        ry_hi = max(ry, sample_elev_at_s(segs, s - 1.5), sample_elev_at_s(segs, s + 1.5)) if has_grade else ry
        g_live = live_solid_y(x, z)
        tp_live = live_surface_y(x, z)
        cut_top = g_live if g_live is not None else (ry + int(trench_surface_y))
        do_crown, do_flank, _ = portal_earth_flags(s, sd, s_p1, s_p2, entry_portal_earth, exit_portal_earth, tunnel_cover)

        if s_p1 <= s <= s_p2:
            # INSIDE MOUNTAIN: STRICTLY excavate bore interior + vault shell ONLY!
            # NEVER cut into the natural mountain surface or its trees behind s_p1/s_p2!
            if twin == 1 and abs_d <= 1.55:
                top_shell = ry_hi + (arch_h if tunnel_style == 0 else (arch_h + 1))
                add_row("DIG", "Earthworks/DIG", ry, top_shell, x, z)
            else:
                bi, b_lo, b_hi = find_bore_for_d(sd, bores)
                if bi >= 0:
                    roof_off = vault_roof_offset(sd, b_lo, b_hi, arch_h, tunnel_style)
                    top_shell = ry_hi + roof_off + 1
                    add_row("DIG", "Earthworks/DIG", ry, top_shell, x, z)
                elif float(r_wall) + 0.55 < abs_d <= float(r_wall) + 1.55:
                    top_shell = ry_hi + (spring_off + 1 if tunnel_style == 0 else (arch_h + 1))
                    add_row("DIG", "Earthworks/DIG", ry, top_shell, x, z)

            # Mountain-safe Clear_Trees: ONLY remove actual vegetation ABOVE solid ground when live terrain is loaded!
            if clear_trees == 1 and g_live is not None and tp_live is not None and tp_live > g_live and abs_d <= float(r_wall) + 5.0:
                dist_in = min(s - s_p1, s_p2 - s)
                do_tree = (clear_trees_scope == 2) or (
                    clear_trees_scope == 1 and tunnel_cover != 0 and (tunnel_cover == 3 or dist_in <= float(cover_length) + 4.0)
                )
                if do_tree:
                    add_row(tree_role, "Earthworks/Clear_Trees", g_live + 1, tp_live, x, z)
        else:
            # Open approach & portal zone (s_out > 0)
            s_out = (s_p1 - s) if s < s_p1 else (s - s_p2)
            cut_active = False
            _, cheek_cut_y, cheek_fill_y = portal_earth_spec(
                x, z, s_out, abs_d, ry, arch_h, spring_off, p_ext, r_wall, r_open,
                trench_bench, cov_slope, portal_style, arch_h, trench_slope
            )

            # On any active Portal_Earth flank: use max(cheek_cut_y, apron_est + 1) so the open-approach trench
            # transitions smoothly onto the portal cheek with ZERO perpendicular vertical cliff, ZERO downward quarry,
            # and ZERO cut into our own green dirt flank!
            flank_active = do_flank and (abs_d > float(r_wall) + 0.55) and (s_out <= float(p_ext) + 6.0)
            apron_est = ry - 2
            if flank_active:
                outside_w = max(0.0, abs_d - float(r_wall + 1))
                w_crest = max(float(ry), float(ry + arch_h + 1) - s_out * 0.5) if (portal_style == 0 and s_out <= float(p_ext)) else float(ry)
                flank_est_f = w_crest - outside_w / float(e_slope)
                if s_out > float(p_ext) - 6.0:
                    t_dr = max(0.0, min(1.0, (s_out - (float(p_ext) - 6.0)) / 12.0))
                    t_dm = t_dr * t_dr * (3.0 - 2.0 * t_dr)
                    dam_est_f = float(ry) - max(0.0, abs_d - float(r_open))
                    apron_est = int(math.ceil(flank_est_f * (1.0 - t_dm) + dam_est_f * t_dm))
                else:
                    apron_est = int(math.ceil(flank_est_f))

            if approach_trench == 1:
                if s_out <= float(p_ext):
                    if abs_d <= float(r_wall) + 0.55:
                        # Always clear existing world dirt/trees cleanly above every concrete portal step & center divider!
                        if s_out <= 2.5 and portal_style == 0:
                            bi_p, b_lo_p, b_hi_p = find_bore_for_d(sd, bores)
                            if bi_p >= 0:
                                r_off_p = vault_roof_offset(sd, b_lo_p, b_hi_p, arch_h, 0)
                            elif twin == 1 and abs_d <= 1.55:
                                r_off_p = arch_h - 1
                            else:
                                r_off_p = spring_off + 2
                            if do_crown:
                                dig_hi = max(ry + arch_h + 1, min(cut_top, ry + arch_h + 2))
                            else:
                                t_lip = max(0.0, min(1.0, (s_out - 0.5) / 2.0))
                                hug_hi = ry + r_off_p + 2 + int(round(t_lip * 2.0))
                                dig_hi = max(ry + r_off_p + 1, min(cut_top, hug_hi))
                        else:
                            dig_hi = max(ry + arch_h + 2, cut_top)
                        add_row("DIG", "Earthworks/DIG", ry, dig_hi, x, z)
                        cut_active = True
                    else:
                        lo_dig = max(cheek_cut_y, apron_est + 1) if flank_active else cheek_cut_y
                        if lo_dig <= cut_top:
                            add_row("DIG", "Earthworks/DIG", lo_dig, cut_top, x, z)
                            cut_active = True
                else:
                    lo_dig = max(cheek_cut_y, apron_est + 1) if flank_active else cheek_cut_y
                    if lo_dig <= cut_top:
                        add_row("DIG", "Earthworks/DIG", lo_dig, cut_top, x, z)
                        cut_active = True

            # Dedicated "Get Rid of Trees" Heavymatics (Earthworks/Clear_Trees):
            if clear_trees == 1:
                if g_live is not None and tp_live is not None:
                    if tp_live > g_live:
                        dam_h = max(int(embankment_depth), max(0, ry - g_live))
                        cut_h = max(0, g_live - ry) if approach_trench == 1 else 0
                        if s_out > float(p_ext):
                            slope_reach = max(dam_h, (int(math.ceil(float(cut_h) * sl_mult)) + int(trench_bench)) if approach_trench == 1 else 0)
                            tree_reach = float(r_open + slope_reach + tree_margin)
                        else:
                            tree_reach = float(r_wall + max(4, dam_h, flank_tree_pad if flank_active else 0) + tree_margin)
                            if cheek_fill_y > g_live or flank_active:
                                cut_active = True
                        if cut_active or abs_d <= tree_reach:
                            add_row(tree_role, "Earthworks/Clear_Trees", g_live + 1, tp_live, x, z)
                else:
                    # Offline / parametric placement (no live terrain loaded):
                    eff_floor = min(tree_floor, -int(embankment_depth)) if (tree_floor <= 0 and int(embankment_depth) > 0) else tree_floor
                    dam_span = max(int(embankment_depth), max(0, -eff_floor))
                    if flank_active:
                        # Controlled, tight overhead clearing ONLY strictly ABOVE the flank surface (never dives below apron_y
                        # and never carves a mountain quarry!). Only clears explicit single-side Portal_Earth flanks within tight reach.
                        outside_w = max(0.0, abs_d - float(r_wall + 1))
                        w_crest = max(float(ry), float(ry + arch_h + 1) - s_out * 0.5) if (portal_style == 0 and s_out <= float(p_ext)) else float(ry)
                        apron_est = int(math.ceil(w_crest - outside_w / float(e_slope)))
                        if apron_est >= ry and outside_w <= float(flank_tree_pad):
                            lo_f = max(ry + 1, apron_est + 1)
                            if int(tunnel_cover) >= 2:
                                # In bulk Hillside Mound mode (both sides), keep Clear_Trees high above cut_top so buried hills aren't cut!
                                lo_f = max(lo_f, cut_top + 1)
                            add_row(tree_role, "Earthworks/Clear_Trees", lo_f, cut_top + tree_h, x, z)
                    elif s_out > float(p_ext):
                        tree_reach = float(r_open + dam_span + tree_margin)
                        if cut_active:
                            if eff_floor < 0 and abs_d <= tree_reach:
                                add_row(tree_role, "Earthworks/Clear_Trees", ry + eff_floor, cut_top + tree_h, x, z)
                            else:
                                add_row(tree_role, "Earthworks/Clear_Trees", cut_top + 1, cut_top + tree_h, x, z)
                        elif abs_d <= tree_reach:
                            add_row(tree_role, "Earthworks/Clear_Trees", ry + eff_floor, cut_top + tree_h, x, z)
                    else:
                        tree_reach = float(r_wall + max(4, dam_span) + tree_margin)
                        if abs_d <= float(r_wall) + 0.55:
                            lo_p = max(ry + arch_h + 2, cut_top) + 1
                            add_row(tree_role, "Earthworks/Clear_Trees", lo_p, cut_top + tree_h, x, z)
                        elif abs_d <= tree_reach:
                            if eff_floor < 0 and s_out > float(p_ext) * 0.30:
                                frac_in = max(0.0, min(1.0, (s_out - float(p_ext) * 0.30) / max(1.0, float(p_ext) * 0.70)))
                                lo_cheek = int(round(float(ry + eff_floor) * frac_in + float(cheek_cut_y) * (1.0 - frac_in)))
                                if cut_active and lo_cheek >= cheek_cut_y:
                                    lo_cheek = cut_top + 1
                                add_row(tree_role, "Earthworks/Clear_Trees", lo_cheek, cut_top + tree_h, x, z)
                            elif cut_active:
                                add_row(tree_role, "Earthworks/Clear_Trees", cut_top + 1, cut_top + tree_h, x, z)

    # Coalesce horizontal X runs and adjacent Z rows into compact geo.role_box volumes per region
    spans = {}
    for key in sorted(rows):
        role, reg_name, lo, hi, z = key
        xs = sorted(rows[key])
        start = xs[0]
        last = start
        for x in xs + [xs[-1] + 2]:
            if x > last + 1:
                k = (role, reg_name, lo, hi, start, last)
                if k in spans:
                    first, end = spans[k]
                    if end + 1 == z:
                        spans[k] = (first, z)
                    else:
                        geo.role_box(start, lo, first, last, hi, end, role, reg_name)
                        spans[k] = (z, z)
                else:
                    spans[k] = (z, z)
                start = x
            last = x
    for k in spans:
        role, reg_name, lo, hi, start, last = k
        first, end = spans[k]
        geo.role_box(start, lo, first, last, hi, end, role, reg_name)

# 2. Disjoint primary component path per emitted block (exact union with geo.blocks())
paths = {}
for x, y, z, m in geo.blocks():
    if m not in paths:
        kind = strip_props(m).split(":")[-1]
        if m == pave_id or m == mark_id:
            cat = "Roadway"
        elif kind in ("stone_brick_wall", "iron_bars", "stone_brick_stairs"):
            cat = "Barriers"
        elif kind in ("torch", "wall_torch"):
            cat = "Lighting"
        elif m == verge_id or m == cover_id or kind in ("coarse_dirt", "grass_block", "podzol"):
            cat = "Earthworks"
        else:
            cat = "Tunnel"
        paths[m] = cat + "/" + kind
    geo.add_to_group(paths[m], x, y, z)
