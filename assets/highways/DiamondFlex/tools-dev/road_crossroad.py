# Perpendicular urban arterial / Bundesstrasse crossroad along Z, with independent N/S lengths
# and optional Stuttgart Charlottenplatz-style rounded flared bridge deck (solid curved edge + unbroken white stripe!).
r_cross_stripe, r_cross_curb = cross_metrics(cross_lanes)
w_ramp, ramp_gap, z_ramp, z_bridge, z_merge, shift_len = ramp_metrics(hwy_lanes, ramp_lanes, ramp_style)
deck_h = clearance + 3
z_north, z_south = cross_bounds(
    hwy_lanes, ramp_lanes, ramp_style, cross_approach, clearance,
    cross_north_y, cross_south_y, cross_north_stub, cross_south_stub
)

z_int_lo = z_ramp - w_ramp + 1
z_int_hi = z_ramp + w_ramp - 1
flare = bridge_flare(z_bridge, bridge_style)

for z in range(-z_north, z_south + 1):
    a = abs(z)
    h = cross_y_at(z, hwy_lanes, ramp_lanes, ramp_style, cross_approach, clearance, cross_north_y, cross_south_y)
    on_bridge = (a <= z_bridge)
    in_int = (z_int_lo <= a <= z_int_hi) or (flare > 0 and a == z_bridge + 1)
    under = deck if on_bridge else subbase

    if on_bridge:
        rx_curb = bridge_curb_x(z, r_cross_curb, z_bridge, bridge_style)
        # Look ahead toward outer bridge end so deck & curb solidly support every stepped wall along the arc!
        rx_next = bridge_curb_x(z + (1 if z >= 0 else -1), r_cross_curb, z_bridge, bridge_style) if a < z_bridge else (r_cross_curb + flare)
        rx_prev = bridge_curb_x(z - (1 if z > 0 else -1), r_cross_curb, z_bridge, bridge_style) if a > 0 else r_cross_curb
        rx_outer = max(rx_curb, rx_next)
        rx_stripe_lo = min(rx_curb, rx_prev) - 1
    else:
        rx_curb = r_cross_curb
        rx_outer = r_cross_curb
        rx_stripe_lo = r_cross_curb - 1

    for x in range(-rx_outer, rx_outer + 1):
        ax = abs(x)
        if on_bridge and bridge_style == 1 and ax >= rx_curb:
            # Solid curb stair under every stepped wall block along the Charlottenplatz arc (zero floating walls!)
            m = curb_stair("east" if x > 0 else "west")
        elif ax == rx_curb:
            if in_int:
                m = pavement
            else:
                m = curb_stair("east" if x > 0 else "west")
        elif on_bridge and bridge_style == 1 and rx_curb > r_cross_curb and rx_stripe_lo <= ax < rx_curb:
            # Continuous unbroken white ribbon hugging the curved guardrail
            m = marking
        elif ax > r_cross_curb:
            m = pavement
        elif ax == r_cross_stripe:
            if in_int or (on_bridge and rx_curb > r_cross_curb + 1):
                m = pavement if in_int else (marking if (z % 8 < 4) else pavement)
            else:
                m = marking
        elif x == 0:
            if in_int:
                m = pavement
            else:
                m = marking if (cross_lanes == 2 or (z % 8 < 4)) else pavement
        elif cross_lanes == 2 and ax == 4:
            m = pavement if in_int else (marking if (z % 8 < 4) else pavement)
        else:
            m = pavement

        geo.set(x, h - 1, z, under)
        geo.set(x, h, z, m)
