# Shared geometry helpers for DiamondFlex (Vitruvius Python sandbox safe).
import math

DIRS4 = [(1, 0, "east"), (-1, 0, "west"), (0, 1, "south"), (0, -1, "north")]
NEAR8 = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)]

def hwy_metrics(hwy_lanes):
    # Autobahn mainline: inner white stripe flush with median curb (r=4),
    # driving lanes + 4/4 dashes, outer white stripe (r_out_stripe),
    # 3-block emergency safety lane (Standstreifen), then outer curb (r_curb).
    r_out_stripe = 4 + 4 * hwy_lanes
    r_curb = r_out_stripe + 4
    r_verge = r_curb + 3
    return r_out_stripe, r_curb, r_verge

def cross_metrics(cross_lanes):
    # Bundesstrasse / arterial: white outer stripe directly adjacent to gutter/curb.
    r_stripe = 4 * cross_lanes
    r_curb = r_stripe + 1
    return r_stripe, r_curb

def ramp_metrics(hwy_lanes, ramp_lanes, ramp_style):
    r_out_stripe, r_hwy_curb, _ = hwy_metrics(hwy_lanes)
    # 1L: 3w lane + inner/outer white stripes (±2) + curbs (±3) = 7w total
    # 2L: 3w+1w+3w lanes + inner/outer white stripes (±4) + curbs (±5) = 11w total
    w_ramp = 3 if ramp_lanes == 1 else 5
    # Tight Urban: retaining wall sits 2 blocks behind highway curb (1 block pilaster relief + wall face)
    # Sloped Embankment: ramp runs diagonally down the dam so at the crest (Y=10) it needs 11 blocks,
    # tapering smoothly inward as it descends to Y=0 (saving huge space!).
    ramp_gap = 2 if ramp_style == 0 else 11
    z_ramp = r_hwy_curb + ramp_gap + w_ramp
    z_bridge = r_hwy_curb + ramp_gap - 1
    z_merge = r_out_stripe + (w_ramp - 1)
    # Tight Urban shifts laterally on the flat after the retaining wall ends;
    # Sloped Embankment shifts diagonally during the descent itself, needing only a short 16-block gore flare!
    shift_len = 44 if ramp_style == 0 else 16
    return w_ramp, ramp_gap, z_ramp, z_bridge, z_merge, shift_len

def quad_stations(hwy_lanes, cross_lanes, ramp_lanes, ramp_style, ramp_grade, taper_len, clearance, offset):
    _, r_cross_curb = cross_metrics(cross_lanes)
    _, _, _, _, _, shift_len = ramp_metrics(hwy_lanes, ramp_lanes, ramp_style)
    deck_h = clearance + 3
    x_crest = r_cross_curb + 20 + offset
    climb_len = deck_h * ramp_grade
    x_foot = x_crest + climb_len
    x_gore = x_foot + shift_len
    x_taper_end = x_gore + taper_len
    x_return_end = x_taper_end + 20
    return deck_h, x_crest, x_foot, x_gore, x_taper_end, x_return_end

def hwy_half_len(hwy_lanes, cross_lanes, ramp_lanes, ramp_style, ramp_grade, taper_len, hwy_stub, clearance, sw_off, se_on, ne_off, nw_on):
    best = 0
    for off in [sw_off, se_on, ne_off, nw_on]:
        _, _, _, _, _, x_ret = quad_stations(hwy_lanes, cross_lanes, ramp_lanes, ramp_style, ramp_grade, taper_len, clearance, off)
        if x_ret > best:
            best = x_ret
    return best + hwy_stub

def bridge_flare(z_bridge, bridge_style):
    if bridge_style == 0:
        return 0
    return min(14, max(8, z_bridge // 2))

def bridge_curb_x(z, r_cross_curb, z_bridge, bridge_style):
    flare = bridge_flare(z_bridge, bridge_style)
    if flare == 0 or abs(z) > z_bridge:
        return r_cross_curb
    t = min(1.0, float(abs(z)) / float(max(1, z_bridge)))
    # Smooth quadratic-circular blend (never jumps >1-2 blocks per Z step at the ends!)
    s = t * t * (0.45 + 0.55 * t)
    extra = int(round(float(flare) * s))
    return r_cross_curb + extra

def cross_bounds(hwy_lanes, ramp_lanes, ramp_style, cross_approach, clearance, cross_north_y=0, cross_south_y=0, cross_north_stub=18, cross_south_stub=18):
    w_ramp, _, z_ramp, _, _, _ = ramp_metrics(hwy_lanes, ramp_lanes, ramp_style)
    deck_h = clearance + 3
    z_int_outer = z_ramp + w_ramp
    if cross_approach == 1:
        return z_int_outer + cross_north_stub, z_int_outer + cross_south_stub
    dy_n = abs(deck_h - cross_north_y)
    dy_s = abs(deck_h - cross_south_y)
    z_n = z_int_outer + (10 + dy_n * 12 if dy_n > 0 else 0) + cross_north_stub
    z_s = z_int_outer + (10 + dy_s * 12 if dy_s > 0 else 0) + cross_south_stub
    return z_n, z_s

def cross_y_at(z, hwy_lanes, ramp_lanes, ramp_style, cross_approach, clearance, cross_north_y=0, cross_south_y=0):
    w_ramp, _, z_ramp, _, _, _ = ramp_metrics(hwy_lanes, ramp_lanes, ramp_style)
    deck_h = clearance + 3
    if cross_approach == 1:
        return deck_h
    target = cross_north_y if z < 0 else cross_south_y
    z_crest = z_ramp + w_ramp + 10
    a = abs(z)
    if a <= z_crest or target == deck_h:
        return deck_h
    steps = (a - z_crest) // 12
    if target < deck_h:
        return max(target, deck_h - steps)
    return min(target, deck_h + steps)

def ramp_profile(a, hwy_lanes, cross_lanes, ramp_lanes, ramp_style, ramp_grade, taper_len, clearance, offset):
    _, r_hwy_curb, _ = hwy_metrics(hwy_lanes)
    w_ramp, _, z_ramp, _, z_merge, shift_len = ramp_metrics(hwy_lanes, ramp_lanes, ramp_style)
    deck_h, x_crest, x_foot, x_gore, _, _ = quad_stations(hwy_lanes, cross_lanes, ramp_lanes, ramp_style, ramp_grade, taper_len, clearance, offset)
    if a <= x_crest:
        return deck_h, float(z_ramp)
    if ramp_style == 1:
        # Sloped Embankment: run diagonally sideways down the dam as elevation drops!
        # At x_crest (Y=deck_h) -> z_ramp; at x_foot (Y=0) -> r_hwy_curb + w_ramp + 1;
        # then smoothly finish the last few blocks into z_merge over shift_len.
        z_foot = float(r_hwy_curb + w_ramp + 1)
        if a <= x_foot:
            t = float(a - x_crest) / float(max(1, x_foot - x_crest))
            h = max(0, deck_h - (a - x_crest) // ramp_grade)
            zc = z_ramp + (z_foot - z_ramp) * t
            return h, zc
        t = min(1.0, max(0.0, float(a - x_foot) / float(max(1, shift_len))))
        s = t * t * (3.0 - 2.0 * t)
        zc = z_foot + (z_merge - z_foot) * s
        return 0, zc
    if a <= x_foot:
        h = max(0, deck_h - (a - x_crest) // ramp_grade)
        return h, float(z_ramp)
    t = min(1.0, max(0.0, float(a - x_foot) / float(shift_len)))
    s = t * t * t * (t * (t * 6.0 - 15.0) + 10.0)
    zc = z_ramp + (z_merge - z_ramp) * s
    return 0, zc

def curb_stair(face):
    return "minecraft:stone_brick_stairs[facing=" + face + ",half=bottom,shape=straight]"

def lip_stair(face):
    return "minecraft:cobblestone_stairs[facing=" + face + ",half=top,shape=straight]"
