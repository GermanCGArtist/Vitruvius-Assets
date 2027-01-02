# Shared sandbox-safe centerline, SDF sweeper, grade, cross-section, and blockstate helpers for Highway_Tunnel.
# Strictly adheres to Vitruvius PyScript subset: no classes, no try/except, only import math.
import math

CELL_SIZE = 12
DIRS4 = [(1, 0, "east"), (-1, 0, "west"), (0, 1, "south"), (0, -1, "north")]
NEAR8 = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)]


def strip_props(blk):
    b = blk if ":" in blk else "minecraft:" + blk
    k = b.find("[")
    return b[:k] if k >= 0 else b


def norm_blk(blk):
    return blk if ":" in blk else "minecraft:" + blk


def stair_blk(base_blk, face, half_str):
    return strip_props(base_blk) + "[facing=" + face + ",half=" + half_str + ",shape=straight]"


def slab_blk(base_blk, kind):
    return strip_props(base_blk) + "[type=" + kind + "]"


def cardinal_face(dx, dz):
    if abs(dx) >= abs(dz):
        return "east" if dx >= 0.0 else "west"
    return "south" if dz >= 0.0 else "north"


def tunnel_metrics(profile, lanes_per_dir):
    # Returns dict of lateral d-coordinates (symmetric around centerline d = 0):
    # Autobahn 2x (profile == 0):
    #   L=2 matches basic_autobahn_2x_b (48w/49w symmetric):
    #     median |d| <= 2, inner curb |d| = 3, inner stripe |d| = 4,
    #     lanes + 4/4 dashes up to r_out_stripe = 4 + 4*L (12 for L=2, 16 for L=3),
    #     3-block Standstreifen shoulder up to r_curb - 1, outer curb r_curb = r_out_stripe + 4 (16 for L=2, 20 for L=3),
    #     tunnel outer walkway |d| = r_curb + 1, tunnel outer wall |d| = r_curb + 2,
    #     open approach fence |d| = r_curb + 4, open approach outer verge |d| <= r_curb + 7.
    #   Twin bores:
    #     Left bore:  d in [-(r_curb + 2), -1]  (walkway at -2 and -(r_curb+1), wall at -1 and -(r_curb+2))
    #     Center core: d in [-1, +1] (3-block solid divider between bores)
    #     Right bore: d in [+1, +(r_curb + 2)]
    # Bundesstrasse (profile == 1):
    #   L=1 matches Bundesstrasse_standart_tunnel_surface_a (13w interior, 15w outer):
    #     d=0 dashed center, |d|=1..3 lanes, |d|=4 edge stripe, |d|=5 curb, |d|=6 walkway, |d|=7 wall.
    #   L=2 (4-lane arterial): r_stripe=8, r_curb=9, walkway=10, wall=11.
    if profile == 0:
        l_cnt = max(2, min(3, int(lanes_per_dir)))
        r_out_stripe = 4 + 4 * l_cnt
        r_curb = r_out_stripe + 4
        r_walk = r_curb + 1
        r_wall = r_curb + 2
        r_fence = r_curb + 4
        r_open = r_curb + 7
        bores = [(-r_wall, -1), (1, r_wall)]
        return {
            "twin": 1,
            "lanes": l_cnt,
            "r_in_curb": 3,
            "r_in_stripe": 4,
            "r_out_stripe": r_out_stripe,
            "r_curb": r_curb,
            "r_walk": r_walk,
            "r_wall": r_wall,
            "r_fence": r_fence,
            "r_open": r_open,
            "bores": bores,
        }
    l_cnt = max(1, min(2, int(lanes_per_dir)))
    r_out_stripe = 4 * l_cnt
    r_curb = r_out_stripe + 1
    r_walk = r_curb + 1
    r_wall = r_curb + 2
    r_open = r_curb + 3
    bores = [(-r_wall, r_wall)]
    return {
        "twin": 0,
        "lanes": l_cnt,
        "r_in_curb": 0,
        "r_in_stripe": 0,
        "r_out_stripe": r_out_stripe,
        "r_curb": r_curb,
        "r_walk": r_walk,
        "r_wall": r_wall,
        "r_fence": 0,
        "r_open": r_open,
        "bores": bores,
    }


def bore_arch_height(b_lo, b_hi, clearance, tunnel_style):
    # Returns vault crown height above road Y (roof lining sits at ry + arch_h).
    # Guarantees at least `clearance` full clear air blocks above EVERY driving lane and shoulder,
    # even at half-block curve edges!
    if tunnel_style == 1:
        # Low ribbed box (tunnel_low_a): ceiling lining at y + clearance + 2 so recessed slabs/corbels stay >= clearance + 1
        return clearance + 2
    half_b = max(3.5, float(b_hi - b_lo) * 0.5)
    spring_off = max(4, clearance - 2)
    rise = max(4, min(6, int(round(half_b * 0.68))))
    return spring_off + rise


def vault_roof_offset(d_f, b_lo, b_hi, arch_h, tunnel_style):
    # Continuous elliptical vault profile matching Bundesstrasse_standart_tunnel_deep_a.
    # Returns integer roof_off (lining block sits at ry + roof_off; haunch corbel sits at roof_off - 1).
    if tunnel_style == 1:
        return arch_h
    mid_b = 0.5 * float(b_lo + b_hi)
    half_b = max(3.0, 0.5 * float(b_hi - b_lo))
    rise = max(4, min(6, int(round(half_b * 0.68))))
    spring_off = arch_h - rise
    frac = abs(d_f - mid_b) / half_b
    if frac >= 1.0:
        return spring_off
    curve = math.sqrt(max(0.0, 1.0 - frac * frac))
    return spring_off + int(round(float(rise) * curve))


def grade_elev_at(s, exit_y, grade_run, s_g0, s_g1):
    # Top-level elevation helper (no nested closure so Vitruvius PyScript resolves all locals cleanly!)
    if exit_y == 0:
        return 0.0
    if s <= s_g0:
        return 0.0
    if s >= s_g1:
        return float(exit_y)
    avail = max(1.0, s_g1 - s_g0)
    req = float(abs(exit_y) * max(1, int(grade_run)))
    if avail > req:
        pad = 0.5 * (avail - req)
        if s <= s_g0 + pad:
            return 0.0
        if s >= s_g1 - pad:
            return float(exit_y)
        t = (s - (s_g0 + pad)) / req
        return float(exit_y) * t
    t = (s - s_g0) / avail
    return float(exit_y) * t


def build_centerline(curve_obj, turn_angle, curve_radius, entry_tunnel_len, exit_tunnel_len, entry_approach_len, exit_approach_len, exit_y, grade_run, grade_zone):
    # Builds finely sampled 3D centerline polyline + portal/arc stations.
    # Parametric mode: entry starts at (0, 0, 0) heading South (+Z), turns right toward West (-X) for Turn_Angle > 0,
    # left toward East (+X) for Turn_Angle < 0, or stays straight along +Z for Turn_Angle == 0.
    # Custom curve1 mode: uses curve1.points directly (honoring authored 3D Y elevation).
    custom_pts = None
    if curve_obj is not None:
        raw_pts = getattr(curve_obj, "points", None)
        if raw_pts and len(raw_pts) >= 2:
            custom_pts = [(float(p[0]), float(p[1]), float(p[2])) for p in raw_pts]

    if custom_pts is not None:
        # Subdivide custom polyline to <= 2.5 block spacing for fast smooth SDF queries
        pts = [custom_pts[0]]
        for i in range(len(custom_pts) - 1):
            ax, ay, az = custom_pts[i]
            bx, by, bz = custom_pts[i + 1]
            seg_l = math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az))
            steps = max(1, int(math.ceil(seg_l / 2.5)))
            for k in range(1, steps + 1):
                t = float(k) / float(steps)
                pts.append((ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t))
        total_len = 0.0
        for i in range(len(pts) - 1):
            dx = pts[i + 1][0] - pts[i][0]
            dz = pts[i + 1][2] - pts[i][2]
            total_len += math.sqrt(dx * dx + dz * dz)
        ent_a = min(float(entry_approach_len), total_len * 0.22)
        ext_a = min(float(exit_approach_len), total_len * 0.22)
        s_p1 = ent_a
        s_p2 = max(s_p1 + 12.0, total_len - ext_a)
        return pts, s_p1, s_p2, s_p1, s_p2, total_len, True

    # Parametric straight-or-curved centerline
    s_p1 = float(max(4, int(entry_approach_len)))
    s_arc_start = s_p1 + float(max(4, int(entry_tunnel_len)))
    ang_deg = int(turn_angle)
    rad = float(ang_deg) * math.pi / 180.0
    R = float(max(36, int(curve_radius)))
    arc_len = abs(rad) * R if ang_deg != 0 else 0.0
    s_arc_end = s_arc_start + arc_len
    s_p2 = s_arc_end + float(max(4, int(exit_tunnel_len)))
    total_len = s_p2 + float(max(4, int(exit_approach_len)))

    # Determine grading window [s_g0, s_g1]
    if grade_zone == 1 and arc_len >= 8.0:
        s_g0 = s_arc_start
        s_g1 = s_arc_end
    elif grade_zone == 2:
        s_g0 = 2.0
        s_g1 = total_len - 2.0
    else:
        # Full Tunnel: keep 2 blocks level right at each portal mouth
        s_g0 = s_p1 + 2.0
        s_g1 = max(s_g0 + 2.0, s_p2 - 2.0)

    pts = []
    # 1. Straight entry (0 -> s_arc_start) along +Z: subdivide only at grade/portal breakpoints
    s_breaks = [0.0, s_p1, s_arc_start]
    if exit_y != 0:
        for sb in (s_g0, s_g1):
            if 0.0 < sb < s_arc_start:
                s_breaks.append(sb)
        avail_g = max(1.0, s_g1 - s_g0)
        req_g = float(abs(exit_y) * max(1, int(grade_run)))
        if avail_g > req_g:
            pad_g = 0.5 * (avail_g - req_g)
            for sb in (s_g0 + pad_g, s_g1 - pad_g):
                if 0.0 < sb < s_arc_start:
                    s_breaks.append(sb)
    s_breaks.sort()
    uniq1 = []
    for sb in s_breaks:
        if not uniq1 or sb - uniq1[-1] > 1e-6:
            uniq1.append(sb)
    for sb in uniq1:
        pts.append((0.0, grade_elev_at(sb, exit_y, grade_run, s_g0, s_g1), sb))

    # 2. Circular arc (s_arc_start -> s_arc_end): 4-block chord step (sagitta < 0.03 blocks -> voxel-identical & ultra-fast!)
    if ang_deg != 0:
        sgn = 1.0 if ang_deg > 0 else -1.0
        cx = -sgn * R
        cz = s_arc_start
        n_arc = max(8, int(math.ceil(arc_len / 4.0)))
        for k in range(1, n_arc + 1):
            frac = float(k) / float(n_arc)
            th = abs(rad) * frac
            s = s_arc_start + arc_len * frac
            px = cx + sgn * R * math.cos(th)
            pz = cz + R * math.sin(th)
            pts.append((px, grade_elev_at(s, exit_y, grade_run, s_g0, s_g1), pz))
        end_x, _, end_z = pts[-1]
        ex_tx = -sgn * math.sin(abs(rad))
        ex_tz = math.cos(abs(rad))
    else:
        end_x = 0.0
        end_z = s_arc_start
        ex_tx = 0.0
        ex_tz = 1.0

    # 3. Straight exit (s_arc_end -> total_len): subdivide only at grade/portal breakpoints!
    s_breaks2 = [s_p2, total_len]
    if exit_y != 0:
        for sb in (s_g0, s_g1):
            if s_arc_end < sb < total_len:
                s_breaks2.append(sb)
        avail_g = max(1.0, s_g1 - s_g0)
        req_g = float(abs(exit_y) * max(1, int(grade_run)))
        if avail_g > req_g:
            pad_g = 0.5 * (avail_g - req_g)
            for sb in (s_g0 + pad_g, s_g1 - pad_g):
                if s_arc_end < sb < total_len:
                    s_breaks2.append(sb)
    s_breaks2.sort()
    uniq2 = []
    for sb in s_breaks2:
        if sb > s_arc_end + 1e-6 and (not uniq2 or sb - uniq2[-1] > 1e-6):
            uniq2.append(sb)
    for sb in uniq2:
        d_s = sb - s_arc_end
        pts.append((end_x + ex_tx * d_s, grade_elev_at(sb, exit_y, grade_run, s_g0, s_g1), end_z + ex_tz * d_s))

    return pts, s_p1, s_p2, s_arc_start, s_arc_end, total_len, False


def build_route_index(pts, pad_radius, tunnel_bounds=None, tunnel_pad=None):
    # Builds segment list with cumulative arc length `cum_s` AND cumulative heading `cum_th`,
    # plus a 2D spatial hash grid for fast O(1) SDF queries.
    # Optional tunnel_bounds=(s_p1, s_p2) + tunnel_pad shrinks grid footprint inside the mountain tunnel!
    segs = []
    grid = {}
    cum_s = 0.0
    cum_th = 0.0
    prev_tx = None
    prev_tz = None
    min_x = 1e9
    max_x = -1e9
    min_z = 1e9
    max_z = -1e9

    for i in range(len(pts) - 1):
        ax, ay, az = pts[i]
        bx, by, bz = pts[i + 1]
        dx = bx - ax
        dz = bz - az
        len2 = math.sqrt(dx * dx + dz * dz)
        if len2 < 1e-6:
            continue
        tx = dx / len2
        tz = dz / len2
        dth = 0.0
        if prev_tx is not None:
            cross = prev_tx * tz - prev_tz * tx
            dot = prev_tx * tx + prev_tz * tz
            dth = math.atan2(cross, dot)
        th0 = cum_th
        cum_th += dth
        prev_tx = tx
        prev_tz = tz

        seg_idx = len(segs)
        segs.append((ax, ay, az, bx, by, bz, len2, cum_s, tx, tz, th0, cum_th))
        seg_s0 = cum_s
        cum_s += len2
        seg_s1 = cum_s

        seg_pad = pad_radius
        if tunnel_bounds is not None and tunnel_pad is not None:
            if seg_s0 >= tunnel_bounds[0] + 1.0 and seg_s1 <= tunnel_bounds[1] - 1.0:
                seg_pad = tunnel_pad

        lo_x = min(ax, bx) - seg_pad
        hi_x = max(ax, bx) + seg_pad
        lo_z = min(az, bz) - seg_pad
        hi_z = max(az, bz) + seg_pad
        if lo_x < min_x: min_x = lo_x
        if hi_x > max_x: max_x = hi_x
        if lo_z < min_z: min_z = lo_z
        if hi_z > max_z: max_z = hi_z

        cx0 = int(math.floor(lo_x / CELL_SIZE))
        cx1 = int(math.floor(hi_x / CELL_SIZE))
        cz0 = int(math.floor(lo_z / CELL_SIZE))
        cz1 = int(math.floor(hi_z / CELL_SIZE))
        for cx in range(cx0, cx1 + 1):
            for cz in range(cz0, cz1 + 1):
                key = (cx, cz)
                if key not in grid:
                    grid[key] = []
                grid[key].append(seg_idx)

    bounds = (int(math.floor(min_x)), int(math.ceil(max_x)), int(math.floor(min_z)), int(math.ceil(max_z)))
    return segs, grid, cum_s, bounds


def query_sdf(x, z, segs, grid, max_d):
    # Returns (abs_d, signed_d, s, road_y, tx, tz, theta, end_proj) or None.
    # signed_d > 0 is to the driver's RIGHT (West on Southbound entry: N_right = (-tz, tx)).
    # end_proj is 0 inside [0, total_len], < 0 before entry start, > 0 past exit end.
    cx = int(math.floor(float(x) / CELL_SIZE))
    cz = int(math.floor(float(z) / CELL_SIZE))
    cand = grid.get((cx, cz))
    if not cand:
        return None
    px = float(x)
    pz = float(z)
    best_d2 = max_d * max_d
    best = None
    last_si = len(segs) - 1

    for si in cand:
        ax, ay, az, bx, by, bz, len2, cum_s, tx, tz, th0, th1 = segs[si]
        vx = px - ax
        vz = pz - az
        proj = vx * tx + vz * tz
        end_p = 0.0
        if proj < 0.0:
            t = 0.0
            qx = ax
            qz = az
            if si == 0:
                end_p = proj
        elif proj > len2:
            t = 1.0
            qx = bx
            qz = bz
            if si == last_si:
                end_p = proj - len2
        else:
            t = proj / len2
            qx = ax + tx * proj
            qz = az + tz * proj
        rx = px - qx
        rz = pz - qz
        d2 = rx * rx + rz * rz
        if d2 <= best_d2:
            best_d2 = d2
            d = math.sqrt(d2)
            # Right normal is (-tz, tx); dot((rx, rz), (-tz, tx)) = -rx*tz + rz*tx = tx*rz - tz*rx
            # Check for Southbound (tx=0, tz=1): N_right=(-1, 0), West point rx=-5 -> dot = +5 > 0!
            side_val = -rx * tz + rz * tx
            sd = d if side_val >= 0.0 else -d
            ry = ay + (by - ay) * t
            s = cum_s + len2 * t
            th = th0 + (th1 - th0) * t
            best = (d, sd, s, ry, tx, tz, th, end_p)
    return best


def sample_elev_at_s(segs, target_s):
    if not segs:
        return 0
    if target_s <= 0.0:
        return int(math.floor(segs[0][1] + 0.5))
    last = segs[-1]
    if target_s >= last[7] + last[6]:
        return int(math.floor(last[4] + 0.5))
    lo = 0
    hi = len(segs) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        seg = segs[mid]
        s0 = seg[7]
        s1 = s0 + seg[6]
        if target_s < s0:
            hi = mid - 1
        elif target_s > s1:
            lo = mid + 1
        else:
            t = (target_s - s0) / max(1e-6, seg[6])
            ry = seg[1] + (seg[4] - seg[1]) * t
            return int(math.floor(ry + 0.5))
    return int(math.floor(segs[max(0, min(len(segs) - 1, lo))][1] + 0.5))


def road_y_int(ry_f):
    return int(math.floor(ry_f + 0.5))


def iter_grid_cols(grid):
    # Iterates every integer (x, z) inside occupied spatial-hash cells with ZERO duplicate checks!
    out = []
    for key in grid:
        cx, cz = key
        x0 = cx * CELL_SIZE
        z0 = cz * CELL_SIZE
        for x in range(x0, x0 + CELL_SIZE):
            for z in range(z0, z0 + CELL_SIZE):
                out.append((x, z))
    return out


def iter_envelope_cols(segs, pad_radius):
    # Kept for compatibility; callers can also use iter_grid_cols(grid) directly
    seen = {}
    out = []
    for seg in segs:
        ax, _, az, bx, _, bz = seg[0], seg[1], seg[2], seg[3], seg[4], seg[5]
        x0 = int(math.floor(min(ax, bx) - pad_radius))
        x1 = int(math.ceil(max(ax, bx) + pad_radius))
        z0 = int(math.floor(min(az, bz) - pad_radius))
        z1 = int(math.ceil(max(az, bz) + pad_radius))
        for x in range(x0, x1 + 1):
            for z in range(z0, z1 + 1):
                key = (x, z)
                if key not in seen:
                    seen[key] = 1
                    out.append(key)
    return out


def sample_point_at_s(segs, target_s):
    # Returns (px, py, pz, tx, tz, th) at arc length target_s
    if not segs:
        return 0.0, 0.0, 0.0, 0.0, 1.0, 0.0
    if target_s <= 0.0:
        s0 = segs[0]
        return s0[0], s0[1], s0[2], s0[8], s0[9], s0[10]
    last = segs[-1]
    if target_s >= last[7] + last[6]:
        return last[3], last[4], last[5], last[8], last[9], last[11]
    lo = 0
    hi = len(segs) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        seg = segs[mid]
        s0 = seg[7]
        s1 = s0 + seg[6]
        if target_s < s0:
            hi = mid - 1
        elif target_s > s1:
            lo = mid + 1
        else:
            t = (target_s - s0) / max(1e-6, seg[6])
            px = seg[0] + (seg[3] - seg[0]) * t
            py = seg[1] + (seg[4] - seg[1]) * t
            pz = seg[2] + (seg[5] - seg[2]) * t
            th = seg[10] + (seg[11] - seg[10]) * t
            return px, py, pz, seg[8], seg[9], th
    seg = segs[max(0, min(len(segs) - 1, lo))]
    return seg[0], seg[1], seg[2], seg[8], seg[9], seg[10]


def find_bore_for_d(d_f, bores):
    # Returns (bore_idx, b_lo, b_hi) if d_f is inside or on the wall of a bore, else (-1, 0, 0)
    for bi in range(len(bores)):
        blo, bhi = bores[bi]
        if float(blo) - 0.55 <= d_f <= float(bhi) + 0.55:
            return bi, blo, bhi
    return -1, 0, 0


def resolve_fence_d(met, noise_fence, fence_offset):
    # Returns lateral d-coordinate for Autobahn outer noise fence (0 if disabled or Bundesstrasse).
    # DiamondFlex Plinth (noise_fence == 1): default r_curb + 2 (matches existing Autobahn assets!)
    # Classic Autobahn (noise_fence == 2): default r_curb + 4 (matches basic_autobahn_2x_b!)
    if met["twin"] != 1 or int(noise_fence) == 0:
        return 0
    off = int(fence_offset)
    if off <= 0:
        off = 2 if int(noise_fence) == 1 else 4
    return met["r_curb"] + off


def resolve_open_r(met, noise_fence, fence_offset):
    # Tight outer approach berm matching the active fence style!
    # - DiamondFlex Plinth (noise_fence == 1): 1 block outside fence (r_fence + 1 = 19, eliminates the 5-block dirt shelf!)
    # - Classic Autobahn (noise_fence == 2): 3 blocks outside fence (r_fence + 3 = 23, matches basic_autobahn_2x_b)
    # - Off / Bundesstrasse: clean compact shoulder (r_curb + 3)
    if met["twin"] != 1:
        return met["r_open"]
    rf = resolve_fence_d(met, noise_fence, fence_offset)
    if int(noise_fence) == 1 and rf > 0:
        return rf + 1
    if int(noise_fence) == 2 and rf > 0:
        return rf + 3
    return met["r_curb"] + 3


def live_solid_y(x, z):
    # Returns exact natural solid ground Y (excluding trees/leaves) when Vitruvius live terrain is loaded, else None.
    if terrain.has_data and terrain.loaded(x, z):
        sy = terrain.solid_y(x, z)
        if sy is not None:
            return int(sy)
    return None


def live_surface_y(x, z):
    # Returns top surface Y INCLUDING trees/canopies when Vitruvius live terrain is loaded, else None.
    if terrain.has_data and terrain.loaded(x, z):
        tp = terrain.surface_y(x, z)
        if tp is not None:
            return int(tp)
    return None


def signed_portal_s_out(s, s_p1, s_p2):
    # Signed longitudinal distance outside nearest portal (>0 outside toward approach, 0 at portal plane, <0 inside mountain).
    if s <= 0.5 * (s_p1 + s_p2):
        return s_p1 - s
    return s - s_p2


def portal_earth_flags(s, sd, s_p1, s_p2, entry_portal_earth, exit_portal_earth, tunnel_cover=0):
    # Returns (do_crown, do_flank, is_entry) for the nearest portal.
    # Left/Right are always from the viewer's perspective looking INTO that portal:
    #   Entry (looking +t): Right = sd >= 0, Left = sd <= 0
    #   Exit  (looking -t): Right = sd <= 0, Left = sd >= 0
    # Also unifies Tunnel_Cover in (2, 3) (Portal Hillside Mound / Entire Tunnel Mound) so both flanks & crown
    # get the exact same seamless 0-step solid hillside apron + automatic DIG/Clear_Trees!
    is_entry = (s <= 0.5 * (s_p1 + s_p2))
    mode = int(entry_portal_earth) if is_entry else int(exit_portal_earth)
    tc = int(tunnel_cover)
    if mode <= 0 and tc < 2:
        return False, False, is_entry
    view_right = (sd >= 0.0) if is_entry else (sd <= 0.0)
    do_crown = (mode >= 1) or (tc >= 2)
    do_flank = (tc >= 2) or (mode == 4) or (mode == 2 and view_right) or (mode == 3 and (not view_right))
    return do_crown, do_flank, is_entry


def portal_earth_spec(
    x, z, s_out, abs_d, ry, arch_h, spring_off, p_ext, r_wall, r_open,
    trench_bench, cov_slope, portal_style, roof_ref, trench_slope=1
):
    # Clean retaining-wall-respecting 3D cut-and-fill heights for the portal zone (0 < s_out <= p_ext) and open approach (s_out > p_ext).
    # NEVER digs a ditch behind the concrete cheek wall and NEVER cuts into the untouched mountain behind s_out = 0!
    n_h = int(round((noise(x, 0, z, 14, 42, 2) - 0.5) * 1.4))
    # Slope factor (rise per horizontal block): 0 -> 1.0 (1:1), 1 -> 0.67 (Natural 3:2), 2 -> 0.5 (Gentle 2:1)
    sl_rise = 1.0 if int(trench_slope) == 0 else (0.67 if int(trench_slope) == 1 else 0.5)

    # 1. Exact concrete cheek wall top along |d| = r_wall
    if s_out >= float(p_ext):
        cheek_top = float(ry)
    elif portal_style == 0:
        cheek_top = max(float(ry), min(float(ry + spring_off + 2), float(ry + arch_h) - max(0.0, s_out) * 0.5))
    else:
        frac_w = max(0.0, min(1.0, (float(p_ext) - max(0.0, s_out)) / max(1.0, float(p_ext) - 2.0)))
        cheek_top = float(ry) + float(arch_h) * frac_w

    # 2. Lateral cut slope with smoothstep transition across p_ext + 5 -> p_ext - 5 (zero harsh stone corner!):
    if s_out >= float(p_ext) + 5.0:
        outside = abs_d - float(r_open)
        if outside <= float(trench_bench):
            cheek_cut_y = ry
        else:
            d_s = outside - float(trench_bench)
            cheek_cut_y = ry + max(1, int(round(d_s * sl_rise)) + n_h)
    else:
        t_raw = max(0.0, min(1.0, (float(p_ext) + 5.0 - max(0.0, s_out)) / 10.0))
        t_in = t_raw * t_raw * (3.0 - 2.0 * t_raw)
        bench_r = float(r_open + trench_bench) * (1.0 - t_in) + (float(r_wall) + 0.55) * t_in
        d_lat = max(0.0, abs_d - bench_r)
        end_lift = max(0.0, 5.0 - max(0.0, s_out)) * 1.1
        if d_lat <= 0.0 and t_in < 0.25:
            cheek_cut_y = ry
        else:
            min_cut = int(math.ceil(cheek_top)) + (1 if t_in >= 0.5 else 0)
            cheek_cut_y = max(min_cut, int(round(cheek_top + t_in + d_lat * sl_rise + end_lift)) + n_h)

    # 3. Live-terrain cheek fill buttress (ONLY used when natural terrain dips below the concrete cheek on a valley side)
    outside_wall = max(0.0, abs_d - float(r_wall))
    cheek_fill_y = int(round(cheek_top - outside_wall / float(max(1, cov_slope)))) + n_h
    brow_cut_y = ry + roof_ref + 2
    return brow_cut_y, cheek_cut_y, cheek_fill_y


def portal_extent(portal_style, arch_h, approach_wall_len):
    # Returns how far outside s_p1 / s_p2 the portal structure extends
    if portal_style == 0:
        # Oblique 1:2 scarfed arch hood (portal_deep_a): steps down 1 block per 2 forward
        return max(12, arch_h * 2)
    if portal_style == 1:
        # Curved canopy brow (portal_low_var_01_a)
        return max(8, approach_wall_len)
    if portal_style == 2:
        # 2-wide headwall + 1:2 stepped retaining wingwalls (portal_low_var_02_a)
        return max(2 + arch_h * 2, approach_wall_len)
    # Parapet overpass + vented trench (portal_low_var_03_a + tunnel_trench_low_var_01_a)
    return max(10, approach_wall_len)
