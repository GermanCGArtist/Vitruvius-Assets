# Stage 1: Roadway surface, markings, curbs, tunnel walkways, and open-approach verges.
# Used directly as the fast Layout_Only draft preview too!
met = tunnel_metrics(profile, lanes_per_dir)
pts, s_p1, s_p2, s_arc_start, s_arc_end, total_len, is_custom = build_centerline(
    curve1, turn_angle, curve_radius, entry_tunnel_len, exit_tunnel_len,
    entry_approach_len, exit_approach_len, exit_y, grade_run, grade_zone
)

# Validate grade & radius softly
if not is_custom and exit_y != 0:
    avail_g = (s_arc_end - s_arc_start) if (grade_zone == 1 and s_arc_end > s_arc_start + 8.0) else ((total_len - 4.0) if grade_zone == 2 else max(2.0, s_p2 - s_p1 - 4.0))
    req_g = float(abs(exit_y) * max(1, int(grade_run)))
    if avail_g < req_g:
        eff_g = avail_g / float(abs(exit_y))
        validation.warning(
            "steep_grade",
            "Tunnel grade steeper than Grade_Run",
            "Effective grade is 1 in " + str(round(eff_g, 1)) + " (target 1 in " + str(grade_run) + "). Lengthen tunnel or reduce Exit_Y.",
        )

if not is_custom and turn_angle != 0:
    min_safe_r = met["r_open"] + 12
    if curve_radius < min_safe_r:
        validation.warning(
            "tight_radius",
            "Tight curve radius for twin-bore profile",
            "Curve_Radius (" + str(curve_radius) + ") is tight for outer width " + str(met["r_open"] * 2) + "; recommended >= " + str(min_safe_r) + ".",
        )

if curve1 is not None:
    handles.curve("tunnel_route", curve=curve1, parameter="Tunnel_Route", spline_type="catmull_rom", snap=1,
                  label="Tunnel Route", tooltip="Edit tunnel centerline control points.")

r_open = resolve_open_r(met, noise_fence, fence_offset)
pad = float(max(r_open, met["r_wall"] + 2)) + 2.0
segs, grid, _, _ = build_route_index(pts, pad, (s_p1, s_p2), float(met["r_wall"] + 1.5))

pave_id = norm_blk(pavement)
mark_id = norm_blk(marking)
sub_id = norm_blk(subbase)
lining_id = norm_blk(lining)
verge_id = norm_blk(verge)
curb_base = strip_props(curb)

twin = met["twin"]
r_in_curb = met["r_in_curb"]
r_in_stripe = met["r_in_stripe"]
r_out_stripe = met["r_out_stripe"]
r_curb = met["r_curb"]
r_walk = met["r_walk"]
r_wall = met["r_wall"]
bores = met["bores"]

arch_h = bore_arch_height(bores[0][0], bores[0][1], clearance, tunnel_style)
p_ext = portal_extent(portal_style, arch_h, approach_wall_len)

for x, z in iter_grid_cols(grid):
    q = query_sdf(x, z, segs, grid, pad)
    if q is None:
        continue
    abs_d, sd, s, ry_f, tx, tz, th, end_p = q
    # Keep entry and exit port ends crisp and square (zero semicircular endcaps!)
    if end_p < -0.5 or end_p > 0.5:
        continue
    ry = road_y_int(ry_f)
    di = int(math.floor(abs_d + 0.5))
    # Exact local arc length along this lateral offset: keeps 4/4 dashes identical on inner & outer curves!
    s_local = s - sd * th
    dashed_on = (int(math.floor(s_local)) % 8) < 4

    in_tunnel = (s_p1 <= s <= s_p2)
    in_portal_zone = (s_p1 - float(p_ext) <= s <= s_p2 + float(p_ext))
    # Outward normal for right (sd >= 0) is (-tz, tx), for left (sd < 0) is (tz, -tx)
    side = 1.0 if sd >= 0.0 else -1.0
    out_nx = side * (-tz)
    out_nz = side * tx

    if twin == 1:
        # Autobahn 2x twin carriageway
        if in_tunnel:
            # Inside mountain tunnel: only emit inside the two bores (|d| in 2..r_walk) + center divider subbase
            if di > r_wall:
                continue
            if di <= 1:
                # Center divider core subbase at y - 1 (tunnel_shell builds wall on top)
                geo.set(x, ry - 1, z, sub_id)
                continue
            if di == r_wall:
                geo.set(x, ry - 1, z, sub_id)
                continue
            geo.set(x, ry - 1, z, sub_id)
            if di == 2 or di == r_walk:
                # Flush smooth_stone tunnel walkway (matches Bundesstrasse_standart_tunnel_surface_a)
                geo.set(x, ry, z, lining_id)
            elif di == r_in_curb:
                # Inner curb faces toward median (inward = -out_n)
                geo.set(x, ry, z, stair_blk(curb_base, cardinal_face(-out_nx, -out_nz), "bottom"))
            elif di == r_curb:
                # Outer curb faces outward (+out_n)
                geo.set(x, ry, z, stair_blk(curb_base, cardinal_face(out_nx, out_nz), "bottom"))
            elif di == r_in_stripe or di == r_out_stripe:
                geo.set(x, ry, z, mark_id)
            elif r_in_stripe < di < r_out_stripe:
                is_div = ((di - r_in_stripe) % 4 == 0)
                geo.set(x, ry, z, mark_id if (is_div and dashed_on) else pave_id)
            else:
                # 3-block emergency shoulder (Standstreifen)
                geo.set(x, ry, z, pave_id)
        else:
            # Open approach (and portal transition zone):
            # Inside the portal cheek zone, trim outer dirt verge to r_wall so the hillside slopes cleanly onto the portal cheek!
            max_r = r_wall if in_portal_zone else r_open
            if di > max_r:
                continue
            geo.set(x, ry - 1, z, sub_id)
            if di <= 2:
                # Central dirt median (transitions to smooth_stone walkway right at portal cheek!)
                if in_portal_zone and di == 2:
                    geo.set(x, ry, z, lining_id)
                else:
                    geo.set(x, ry, z, verge_id)
            elif di == r_in_curb:
                geo.set(x, ry, z, stair_blk(curb_base, cardinal_face(-out_nx, -out_nz), "bottom"))
            elif di == r_curb:
                geo.set(x, ry, z, stair_blk(curb_base, cardinal_face(out_nx, out_nz), "bottom"))
            elif di == r_in_stripe or di == r_out_stripe:
                geo.set(x, ry, z, mark_id)
            elif r_in_stripe < di < r_out_stripe:
                is_div = ((di - r_in_stripe) % 4 == 0)
                geo.set(x, ry, z, mark_id if (is_div and dashed_on) else pave_id)
            elif r_out_stripe < di < r_curb:
                geo.set(x, ry, z, pave_id)
            elif di == r_walk and in_portal_zone:
                geo.set(x, ry, z, lining_id)
            else:
                geo.set(x, ry, z, verge_id)
    else:
        # Bundesstrasse single-bore carriageway
        max_r = r_wall if in_tunnel else r_open
        if di > max_r:
            continue
        geo.set(x, ry - 1, z, sub_id)
        if di == r_wall and in_tunnel:
            continue
        if di == 0:
            geo.set(x, ry, z, mark_id if dashed_on else pave_id)
        elif di < r_out_stripe:
            is_div = (di % 4 == 0)
            geo.set(x, ry, z, mark_id if (is_div and dashed_on) else pave_id)
        elif di == r_out_stripe:
            geo.set(x, ry, z, mark_id)
        elif di == r_curb:
            geo.set(x, ry, z, stair_blk(curb_base, cardinal_face(out_nx, out_nz), "bottom"))
        elif di == r_walk and (in_tunnel or in_portal_zone):
            geo.set(x, ry, z, lining_id)
        else:
            geo.set(x, ry, z, verge_id)
