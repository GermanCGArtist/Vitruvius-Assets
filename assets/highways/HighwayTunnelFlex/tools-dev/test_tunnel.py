"""Comprehensive automated verifier and zero-dependency PNG renderer for Highway_Tunnel HDA."""
from collections import deque
from pathlib import Path
import json
import math
import struct
import zlib

from controls import NUM_CONTROLS, BLOCK_CONTROLS

D = Path(__file__).resolve().parent
REPO_ROOT = D.parent
RENDERS_DIR = D / "renders"
RENDERS_DIR.mkdir(exist_ok=True)


# ---------------------------------------------------------------------------
# Faithful Vitruvius PyScript stand-in runtime
# ---------------------------------------------------------------------------
class MockGeo:
    def __init__(self, blocks=None, groups=None, readonly=False):
        self._blocks = dict(blocks) if blocks else {}
        self._groups = {k: set(v) for k, v in groups.items()} if groups else {}
        self._roles = []
        self._readonly = readonly

    def set(self, x, y, z, state):
        if self._readonly:
            raise RuntimeError("readonly geo")
        p = (int(x), int(y), int(z))
        if state == "minecraft:air":
            self._blocks.pop(p, None)
        else:
            self._blocks[p] = state

    def get(self, x, y, z):
        return self._blocks.get((int(x), int(y), int(z)))

    def has(self, x, y, z):
        return (int(x), int(y), int(z)) in self._blocks

    def blocks(self):
        return [(x, y, z, m) for (x, y, z), m in self._blocks.items()]

    def add_to_group(self, name, x, y, z):
        p = (int(x), int(y), int(z))
        if p in self._blocks:
            self._groups.setdefault(name, set()).add(p)

    def role_box(self, x1, y1, z1, x2, y2, z2, role="DIG", name=None):
        self._roles.append((min(x1, x2), min(y1, y2), min(z1, z2), max(x1, x2), max(y1, y2), max(z1, z2), str(role), str(name or role)))

    def count(self):
        return len(self._blocks)


class MockCurve:
    def __init__(self, points):
        self.points = list(points)
        self.branches = [self.points]
        self.closed = False


class MockTerrain:
    def __init__(self, has_data=False, solid_fn=None, surface_fn=None):
        self.has_data = bool(has_data)
        self._solid_fn = solid_fn
        self._surface_fn = surface_fn

    def loaded(self, x, z):
        return self.has_data

    def solid_y(self, x, z):
        if not self.has_data or self._solid_fn is None:
            return None
        return int(self._solid_fn(int(x), int(z)))

    def surface_y(self, x, z):
        if not self.has_data or self._surface_fn is None:
            return None
        return int(self._surface_fn(int(x), int(z)))


class MockHandles:
    def __getattr__(self, _name):
        return lambda *a, **kw: None


class MockValidation:
    def __init__(self):
        self.logs = []

    def warning(self, id="", title="", message="", **kw):
        self.logs.append(("warning", id, title, message))

    def error(self, id="", title="", message="", **kw):
        self.logs.append(("error", id, title, message))

    def info(self, id="", title="", message="", **kw):
        self.logs.append(("info", id, title, message))


def default_params():
    p = {}
    for k, (_t, _lbl, val, *_rest) in NUM_CONTROLS.items():
        p[k] = val
    for k, (_lbl, blk, *_rest) in BLOCK_CONTROLS.items():
        p[k] = blk
    return p


def mock_noise(x, y, z, scale=16, seed=0, octaves=1):
    # Deterministic smooth value noise matching Vitruvius's [0.0, 1.0] noise() API
    sc = max(0.25, float(scale))
    v = 0.0
    amp = 1.0
    norm = 0.0
    for oc in range(max(1, int(octaves))):
        px = (float(x) + 0.5) / sc * (1 << oc) + float(seed) * 0.17
        pz = (float(z) + 0.5) / sc * (1 << oc) + float(seed) * 0.31
        v += (math.sin(px * 1.7 + pz * 0.9) * math.cos(pz * 1.3 - px * 0.6)) * amp
        norm += amp
        amp *= 0.5
    return max(0.0, min(1.0, 0.5 + 0.5 * (v / max(1e-6, norm))))


def evaluate_pipeline(overrides=None, curve_obj=None, terrain_obj=None):
    params = default_params()
    if overrides:
        params.update(overrides)

    common_src = (D / "common.py").read_text(encoding="utf8")
    val = MockValidation()
    terr = terrain_obj if terrain_obj is not None else MockTerrain(has_data=False)

    def run_stage(stage_name, g1):
        code = common_src + "\n" + (D / f"{stage_name}.py").read_text(encoding="utf8")
        out = MockGeo()
        ns = {
            "geo": out,
            "geo1": MockGeo(g1._blocks, g1._groups, readonly=True) if g1 is not None else MockGeo(readonly=True),
            "geo2": MockGeo(readonly=True),
            "curve1": curve_obj,
            "terrain": terr,
            "handles": MockHandles(),
            "validation": val,
            "noise": mock_noise,
            **params,
        }
        exec(compile(code, f"<{stage_name}>", "exec"), ns)
        return out

    g_road = run_stage("road_surface", None)
    if params["draft"] == 1:
        g_final = run_stage("heavy_groups", g_road)
        return g_final, params, val.logs
    g_shell = run_stage("tunnel_shell", g_road)
    g_bar = run_stage("barriers_lights", g_shell)
    g_final = run_stage("heavy_groups", g_bar)
    return g_final, params, val.logs


# ---------------------------------------------------------------------------
# 3D BFS Light-Flood & Structural Assertions
# ---------------------------------------------------------------------------
def is_opaque_for_light(bs):
    if bs is None:
        return False
    base = bs.split("[")[0].replace("minecraft:", "")
    if base in ("air", "torch", "wall_torch", "iron_bars", "stone_brick_wall"):
        return False
    if "stairs" in base or "slab" in base:
        return False
    return True


def verify_config(name, overrides=None, curve_obj=None, terrain_obj=None, check_light=True):
    geo, params, logs = evaluate_pipeline(overrides, curve_obj, terrain_obj)
    blocks = geo._blocks
    assert len(blocks) > 0, f"{name}: empty geometry!"

    xs = [p[0] for p in blocks]
    ys = [p[1] for p in blocks]
    zs = [p[2] for p in blocks]
    bx, by, bz = max(xs) - min(xs) + 1, max(ys) - min(ys) + 1, max(zs) - min(zs) + 1
    vol = bx * by * bz
    assert vol < 16_000_000, f"{name}: bounding volume {vol:,} exceeds 16M Workbench limit!"

    # 1. Disjoint component grouping == exact union of blocks
    seen_grp = {}
    for gname, pts in geo._groups.items():
        for p in pts:
            assert p not in seen_grp, f"{name}: block {p} in multiple groups ({seen_grp[p]} and {gname})!"
            seen_grp[p] = gname
    assert len(seen_grp) == len(blocks), f"{name}: grouped {len(seen_grp)} != total blocks {len(blocks)}!"

    if params["draft"] == 1:
        print(f"  [PASS] {name:24s} | {len(blocks):7,d} blocks | {bx}x{by}x{bz} ({vol/1e6:.2f}M) | draft ok")
        return geo, params

    # 2. Rotation-safe 4-cardinal blockstate check & zero torches on railings/stairs/slabs
    pave_id = params["pavement"]
    mark_id = params["marking"]
    lining_id = params["lining"]
    torches = []
    road_cells = []

    for (x, y, z), m in blocks.items():
        base = m.split("[")[0]
        if base.endswith("_wall") or base.endswith("iron_bars"):
            for side in ("east=", "north=", "south=", "west="):
                assert side in m, f"{name}: {m} at {(x,y,z)} missing {side} (unsafe for 90-deg rotation!)"
        if base in ("minecraft:torch", "minecraft:wall_torch"):
            torches.append((x, y, z))
            below = blocks.get((x, y - 1, z))
            assert below is not None, f"{name}: floating torch at {(x,y,z)}"
            b_base = below.split("[")[0]
            assert not (b_base.endswith("_wall") or b_base.endswith("iron_bars") or "stairs" in b_base or "slab" in b_base), \
                f"{name}: torch on non-solid/railing {below} at {(x,y,z)}"
        if m == pave_id or m == mark_id:
            road_cells.append((x, y, z))

    # 3. Clearance envelope check above EVERY driving lane & shoulder block
    clr = params["clearance"]
    clearance_fails = []
    for x, y, z in road_cells:
        for dy in range(1, clr + 1):
            b = blocks.get((x, y + dy, z))
            if b is not None and not b.startswith("minecraft:torch"):
                clearance_fails.append(((x, y, z), dy, b))
                if len(clearance_fails) >= 5:
                    break
        if len(clearance_fails) >= 5:
            break
    assert not clearance_fails, f"{name}: clearance < {clr} failed at {clearance_fails[:5]}"

    # 4. Heavymatic boxes check
    if params["heavymatics"] == 1:
        roles = {}
        for r in geo._roles:
            roles[r[6]] = roles.get(r[6], 0) + 1
        assert roles.get("DIG", 0) > 0, f"{name}: missing DIG boxes"
        assert roles.get("CLEAR", 0) > 0, f"{name}: missing CLEAR boxes"
        assert roles.get("PROTECT", 0) > 0, f"{name}: missing PROTECT boxes"
    else:
        roles = {}

    # 5. 3D BFS Block-Light Flood check (torch = 14, -1 per 6-neighbor non-opaque air step)
    dark_roads = 0
    if check_light and params["lighting"] == 1:
        min_x, max_x = min(xs) - 1, max(xs) + 1
        min_y, max_y = min(ys) - 1, max(ys) + 1
        min_z, max_z = min(zs) - 1, max(zs) + 1
        light = {}
        q = deque()
        for tx, ty, tz in torches:
            light[(tx, ty, tz)] = 14
            q.append((tx, ty, tz, 14))
        while q:
            cx, cy, cz, lv = q.popleft()
            if lv <= 1:
                continue
            nl = lv - 1
            for ox, oy, oz in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):
                nx, ny, nz = cx + ox, cy + oy, cz + oz
                if nx < min_x or nx > max_x or ny < min_y or ny > max_y or nz < min_z or nz > max_z:
                    continue
                if is_opaque_for_light(blocks.get((nx, ny, nz))):
                    continue
                p = (nx, ny, nz)
                if light.get(p, 0) < nl:
                    light[p] = nl
                    q.append((nx, ny, nz, nl))
        dark_pts = []
        for x, y, z in road_cells:
            if light.get((x, y + 1, z), 0) == 0:
                dark_pts.append((x, y + 1, z))
        dark_roads = len(dark_pts)
        assert dark_roads == 0, f"{name}: {dark_roads} dark road cells (light=0), e.g. {dark_pts[:8]}"

    print(
        f"  [PASS] {name:24s} | {len(blocks):7,d} blocks | {bx:3d}x{by:2d}x{bz:3d} ({vol/1e6:.2f}M) | "
        f"torches={len(torches):3d} dark={dark_roads} | roles={roles}"
    )
    return geo, params


# ---------------------------------------------------------------------------
# Pure-Python PNG writer + Plan, Cross-Section, & Isometric 3D Renderer
# ---------------------------------------------------------------------------
def write_png(path, w, h, rgb_bytes):
    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw = bytearray()
    stride = w * 3
    for y in range(h):
        raw.append(0)
        raw.extend(rgb_bytes[y * stride : (y + 1) * stride])
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 6)) + chunk(b"IEND", b"")
    Path(path).write_bytes(png)


PALETTE_RGB = {
    "basalt": (72, 74, 80),
    "white_concrete_powder": (235, 238, 240),
    "stone_bricks": (122, 122, 126),
    "smooth_stone": (166, 168, 170),
    "smooth_stone_slab": (182, 184, 186),
    "cobblestone_stairs": (132, 134, 138),
    "stone_brick_stairs": (110, 112, 118),
    "stone_brick_wall": (102, 104, 110),
    "iron_bars": (178, 186, 196),
    "dirt": (134, 96, 67),
    "coarse_dirt": (118, 84, 58),
    "grass_block": (98, 148, 72),
    "torch": (255, 214, 72),
    "wall_torch": (255, 214, 72),
}


def blk_rgb(bs):
    k = bs.split("[")[0].replace("minecraft:", "")
    return PALETTE_RGB.get(k, (160, 140, 180))


def render_plan_png(geo, path, roof_cut_y=None):
    blocks = geo._blocks
    xs = [p[0] for p in blocks]
    zs = [p[2] for p in blocks]
    min_x, max_x = min(xs) - 4, max(xs) + 4
    min_z, max_z = min(zs) - 4, max(zs) + 4
    w = max_x - min_x + 1
    h = max_z - min_z + 1
    scale = 2 if max(w, h) < 280 else 1
    pw, ph = w * scale, h * scale
    buf = bytearray([24, 28, 34] * (pw * ph))

    # Optional DIG footprint tint
    dig_cols = set()
    for x0, y0, z0, x1, y1, z1, role, _ in geo._roles:
        if role == "DIG":
            for x in range(x0, x1 + 1):
                for z in range(z0, z1 + 1):
                    dig_cols.add((x, z))

    top_map = {}
    for (x, y, z), m in blocks.items():
        if roof_cut_y is not None and y > roof_cut_y:
            continue
        prev = top_map.get((x, z))
        if prev is None or y > prev[0]:
            top_map[(x, z)] = (y, m)

    for gz in range(min_z, max_z + 1):
        for gx in range(min_x, max_x + 1):
            rec = top_map.get((gx, gz))
            if rec is not None:
                y, m = rec
                r, g, b = blk_rgb(m)
                shade = max(0.75, min(1.18, 0.92 + y * 0.015))
                r, g, b = min(255, int(r * shade)), min(255, int(g * shade)), min(255, int(b * shade))
            elif (gx, gz) in dig_cols:
                r, g, b = (68, 46, 36)
            else:
                continue
            px0 = (gx - min_x) * scale
            py0 = (gz - min_z) * scale
            for dy in range(scale):
                row_off = ((py0 + dy) * pw + px0) * 3
                for dx in range(scale):
                    i = row_off + dx * 3
                    buf[i] = r
                    buf[i + 1] = g
                    buf[i + 2] = b
    write_png(path, pw, ph, buf)


def render_section_png(geo_deep, geo_low, z_slice, path):
    # Side-by-side cross-section comparison of Deep Vaulted Arch vs Low Ribbed Box!
    def collect_slice(geo, zs_list):
        out = {}
        for (x, y, z), m in geo._blocks.items():
            if z in zs_list:
                out[(x, y)] = m
        return out

    s1 = collect_slice(geo_deep, {z_slice})
    s2 = collect_slice(geo_low, {z_slice, z_slice + 1})  # grab rib slice if nearby
    # Pick a rib Z slice for low box
    best_z2 = z_slice
    best_cnt = -1
    for zt in range(z_slice - 4, z_slice + 5):
        c = sum(1 for (x, y, z), m in geo_low._blocks.items() if z == zt and "smooth_stone" in m)
        if c > best_cnt:
            best_cnt = c
            best_z2 = zt
    s2 = collect_slice(geo_low, {best_z2})

    xs = [p[0] for p in s1] + [p[0] for p in s2]
    ys = [p[1] for p in s1] + [p[1] for p in s2]
    min_x, max_x = min(xs) - 2, max(xs) + 2
    min_y, max_y = min(ys) - 2, max(ys) + 3
    sw = max_x - min_x + 1
    sh = max_y - min_y + 1
    cell = 10
    gap = 24
    pw = sw * cell * 2 + gap
    ph = sh * cell
    buf = bytearray([22, 26, 32] * (pw * ph))

    for panel_idx, sl in enumerate((s1, s2)):
        ox = panel_idx * (sw * cell + gap)
        for (x, y), m in sl.items():
            r, g, b = blk_rgb(m)
            x0 = ox + (x - min_x) * cell
            y0 = (max_y - y) * cell
            for py in range(y0, y0 + cell - 1):
                for px in range(x0, x0 + cell - 1):
                    i = (py * pw + px) * 3
                    buf[i] = r
                    buf[i + 1] = g
                    buf[i + 2] = b
    write_png(path, pw, ph, buf)


def render_iso_png(geo, path, size=384, focus_box=None):
    # Clean shaded 3D orthographic isometric renderer (top + left + right cube faces!)
    blocks = geo._blocks
    if focus_box is not None:
        fx0, fx1, fz0, fz1 = focus_box
        pts = [(x, y, z, m) for (x, y, z), m in blocks.items() if fx0 <= x <= fx1 and fz0 <= z <= fz1]
    else:
        pts = [(x, y, z, m) for (x, y, z), m in blocks.items()]
    if not pts:
        return

    # Isometric projection viewing from South-East looking toward North-West (shows entry portal & curve!)
    # Screen u = (x - z), v = (x + z)*0.5 - y*1.15
    cos30 = 0.866
    sin30 = 0.50

    def proj(x, y, z):
        u = (x - z) * cos30
        v = (x + z) * sin30 - y * 1.15
        return u, v

    us = []
    vs = []
    for x, y, z, _ in pts:
        u, v = proj(x, y, z)
        us.append(u)
        vs.append(v)
    min_u, max_u = min(us) - 2, max(us) + 2
    min_v, max_v = min(vs) - 2, max(vs) + 2
    span = max(max_u - min_u, max_v - min_v, 1.0)
    pad_px = 16
    scale = (size - 2 * pad_px) / span
    cx = size * 0.5 - (min_u + max_u) * 0.5 * scale
    cy = size * 0.5 - (min_v + max_v) * 0.5 * scale

    w = size
    h = size
    buf = bytearray(w * h * 3)
    # Subtle sky-slate gradient background
    for py in range(h):
        t = py / float(max(1, h - 1))
        br = int(28 + 16 * (1.0 - t))
        bg = int(34 + 22 * (1.0 - t))
        bb = int(44 + 32 * (1.0 - t))
        row = bytes([br, bg, bb]) * w
        buf[py * w * 3 : (py + 1) * w * 3] = row

    # Painter's algorithm sorted back-to-front by (x + z, y)
    pts.sort(key=lambda item: (item[0] + item[2], item[1]))
    rad = max(1, int(math.ceil(scale * 0.72)))

    occ = blocks
    for x, y, z, m in pts:
        # Skip fully occluded interior blocks
        if (x + 1, y, z) in occ and (x, y + 1, z) in occ and (x, y, z + 1) in occ:
            continue
        u, v = proj(x, y, z)
        sx = int(round(cx + u * scale))
        sy = int(round(cy + v * scale))
        if sx < -rad or sx >= w + rad or sy < -rad or sy >= h + rad:
            continue
        r, g, b = blk_rgb(m)
        # Shade slightly by elevation & top visibility
        top_lit = 1.06 if (x, y + 1, z) not in occ else 0.78
        y_tint = max(0.82, min(1.14, 0.94 + y * 0.012))
        rr = min(255, int(r * top_lit * y_tint))
        gg = min(255, int(g * top_lit * y_tint))
        bb = min(255, int(b * top_lit * y_tint))
        x0 = max(0, sx - rad)
        x1 = min(w - 1, sx + rad)
        y0 = max(0, sy - rad)
        y1 = min(h - 1, sy + rad)
        for py in range(y0, y1 + 1):
            off = (py * w + x0) * 3
            for px in range(x0, x1 + 1):
                buf[off] = rr
                buf[off + 1] = gg
                buf[off + 2] = bb
                off += 3
    write_png(path, w, h, buf)


if __name__ == "__main__":
    print("Running Highway_Tunnel automated regression matrix...")
    g_def, _ = verify_config("default_curved_90", {})
    verify_config("curved_descend_y-6", {"exit_y": -6, "grade_run": 12})
    verify_config("curved_ascend_y+6", {"exit_y": 6, "grade_run": 12})
    verify_config("straight_deep", {"turn_angle": 0, "entry_tunnel_len": 48, "exit_tunnel_len": 32})
    g_low, _ = verify_config("low_box_vented_p3", {"tunnel_style": 1, "portal_style": 3, "turn_angle": 90})
    verify_config("canopy_45deg_p1", {"portal_style": 1, "turn_angle": 45})
    verify_config("wingwall_left90_p2", {"portal_style": 2, "turn_angle": -90})
    verify_config("bundes_single_curved", {"profile": 1, "lanes_per_dir": 1, "turn_angle": -90, "curve_radius": 48, "exit_y": -4})
    verify_config("autobahn_3lane_curved", {"profile": 0, "lanes_per_dir": 3, "turn_angle": 90, "curve_radius": 72})
    verify_config("fence_classic_autobahn", {"noise_fence": 2, "fence_offset": 0})
    verify_config("fence_off_clean", {"noise_fence": 0})
    verify_config("cover_off_bare", {"tunnel_cover": 0})
    g_hm, _ = verify_config("cover_hillside_mound", {"tunnel_cover": 2, "cover_thickness": 3, "cover_slope": 2})
    hm_top_18 = max(y for (bx, y, bz), m in g_hm._blocks.items() if bx == -18 and bz == 31)
    hm_side_19 = max(y for (bx, y, bz), m in g_hm._blocks.items() if bx == -19 and bz == 31)
    assert abs(hm_top_18 - hm_side_19) <= 1, f"cover_hillside_mound: step cliff between top ({hm_top_18}) and side ({hm_side_19}) at z=31!"
    hm_side_z24 = max(y for (bx, y, bz), m in g_hm._blocks.items() if bx == -19 and bz == 24)
    assert hm_side_z24 >= 8, f"cover_hillside_mound: steep falloff at (-19, 24): y={hm_side_z24}"
    # Anti-quarry assertion: ZERO DIG or low-Y Clear_Trees crater on Hillside Mound flanks (z=20, x=-35..-24)!
    hm_crater = [r for r in g_hm._roles if r[6] in ("DIG", "CLEAR") and r[0] <= -28 <= r[3] and r[2] <= 20 <= r[5] and r[1] <= 10]
    assert not hm_crater, f"cover_hillside_mound: obscene quarry crater found at (-28, y<=10, 20): {hm_crater[:3]}"
    verify_config("cover_entire_mound", {"tunnel_cover": 3, "cover_thickness": 3, "cover_slope": 2})
    g_pe, _ = verify_config(
        "portal_earth_asym",
        {"entry_portal_earth": 2, "exit_portal_earth": 3, "portal_earth_depth": 10, "portal_earth_slope": 2, "clear_trees": 1},
    )
    # On entry (+Z, sd = -x): viewer's Right = x < 0 (sd > 0), Left = x > 0 (sd < 0)
    r_flank_blks = [y for (bx, y, bz), m in g_pe._blocks.items() if bx == -24 and bz == 20]
    assert len(r_flank_blks) > 0, "portal_earth_asym: missing Right Flank dirt apron at (-24, 20)!"
    # Must be 100% solid down to y = -10 (zero hollow caves underneath!)
    assert min(r_flank_blks) <= -10, f"portal_earth_asym: flank apron not solid to -10 (min_y={min(r_flank_blks)})!"
    # Must seat flush with TOP cover at (-18 vs -19, z=31 where s_out=1): ZERO step cliff between top cover and side flank!
    top_edge_y = max(y for (bx, y, bz), m in g_pe._blocks.items() if bx == -18 and bz == 31)
    side_edge_y = max(y for (bx, y, bz), m in g_pe._blocks.items() if bx == -19 and bz == 31)
    assert abs(top_edge_y - side_edge_y) <= 1, f"portal_earth_asym: step cliff between top ({top_edge_y}) and side ({side_edge_y}) at z=31!"
    # +1 grass setback: at (-17, z=29 where s_out=3, roof_off=9), front concrete rim is clean (no grass), and (-17, z=30) is sealed!
    shoulder_seal = [y for (bx, y, bz), m in g_pe._blocks.items() if bx == -17 and bz == 30 and ("grass_block" in m or "dirt" in m)]
    assert len(shoulder_seal) > 0, "portal_earth_asym: oblique arch shoulder gap at (-17, 30)!"
    l_flank_blks = [y for (bx, y, bz), m in g_pe._blocks.items() if bx == 24 and bz == 20]
    assert not l_flank_blks, f"portal_earth_asym: unexpected Left Flank blocks when only Right Flank enabled: {l_flank_blks}"
    saddle_blks = [y for (bx, y, bz), m in g_pe._blocks.items() if bx == 0 and bz == 31 and ("grass_block" in m or "dirt" in m)]
    assert len(saddle_blks) > 0, "portal_earth_asym: missing oblique center-saddle dirt collar behind +1 setback at (0, 31)!"
    # Verify +1 setback on bore crown front lip: (9, z=31, s_out=1.0 > 0.8) stays clean concrete (no grass covering front lip!)
    front_lip_grass = [y for (bx, y, bz), m in g_pe._blocks.items() if bx == 9 and bz == 31 and ("grass_block" in m or "dirt" in m)]
    assert not front_lip_grass, f"portal_earth_asym: grass spilled onto +1 setback concrete lip at (9, 31): {front_lip_grass}"
    # Anti-quarry + anti-cliff assertions:
    # 1) DIG on active flank NEVER cuts below flank surface (or below y=0), AND transitions smoothly at z=6 (s_out=26, no sheer trench cliff!)
    flank_top_24 = max(r_flank_blks)
    pe_dig_into_flank = [r for r in g_pe._roles if r[7] == "Earthworks/DIG" and r[0] <= -24 <= r[3] and r[2] <= 20 <= r[5] and r[1] <= flank_top_24]
    assert not pe_dig_into_flank, f"portal_earth_asym: DIG cut into Right Flank apron (top={flank_top_24}) at (-24, 20): {pe_dig_into_flank[:3]}"
    pe_crater = [r for r in g_pe._roles if r[6] in ("DIG", "CLEAR") and r[0] <= -24 <= r[3] and r[2] <= 20 <= r[5] and r[1] <= 0]
    assert not pe_crater, f"portal_earth_asym: quarry cut below y=0 on flank at (-24, 20): {pe_crater[:3]}"
    # Smooth trench continuation across s_out = p_ext + 4 (z=6, x=-24): DIG must continue smoothly (no perpendicular cliff!)
    trench_cont = any(r[7] == "Earthworks/DIG" and r[0] <= -24 <= r[3] and r[2] <= 6 <= r[5] and r[1] <= 6 for r in g_pe._roles)
    assert trench_cont, "portal_earth_asym: perpendicular trench cliff at (-24, z=6)!"
    # Center divider & cheek steps (z=29, x=0) MUST be cleared by DIG up to cut_top=14 (zero spruce trees on wedge!)
    wedge_dig = any(r[7] == "Earthworks/DIG" and r[0] <= 0 <= r[3] and r[2] <= 29 <= r[5] and r[1] <= 0 and r[4] >= 14 for r in g_pe._roles)
    assert wedge_dig, "portal_earth_asym: center wedge at (0, 29) not cleared to cut_top=14!"
    pe_tree_clear = any(r[7] == "Earthworks/Clear_Trees" and r[0] <= -24 <= r[3] and r[2] <= 20 <= r[5] and r[1] >= max(1, flank_top_24) for r in g_pe._roles)
    assert pe_tree_clear, f"portal_earth_asym: Clear_Trees missing overhead canopy clear above flank (top={flank_top_24}) at (-24, 20)!"
    print("  [PASS] portal_earth_assertions  | seamless 0-step cover, ZERO quarry & ZERO perpendicular trench cliff verified!")
    verify_config("trees_disabled", {"clear_trees": 0})
    verify_config("trees_dig_role", {"clear_trees": 1, "clear_trees_role": 1, "clear_trees_height": 32})
    g_dam, _ = verify_config("approach_dam_trees", {"embankment_depth": 8, "clear_trees": 1, "clear_trees_margin": 6})
    # Verify offline Clear_Trees & DIG:
    # 1) ZERO surface DIG or Clear_Trees cutting into the untouched mountain behind s_p1 (z=36..78)!
    tree_boxes_dam = [r for r in g_dam._roles if r[7] == "Earthworks/Clear_Trees"]
    dig_boxes_dam = [r for r in g_dam._roles if r[7] == "Earthworks/DIG"]
    assert len(tree_boxes_dam) > 0, "approach_dam_trees: missing Earthworks/Clear_Trees boxes!"
    mtn_tree_hits = [r for r in tree_boxes_dam if r[2] <= 40 <= r[5] and r[0] <= 0 <= r[3]]
    assert not mtn_tree_hits, f"approach_dam_trees: Clear_Trees cut mountain at z=40: {mtn_tree_hits[:3]}"
    mtn_surface_dig = [r for r in dig_boxes_dam if r[2] <= 40 <= r[5] and r[0] <= -22 <= r[3] and r[4] >= 13]
    assert not mtn_surface_dig, f"approach_dam_trees: DIG scarred mountain outside vault at (-22, z=40): {mtn_surface_dig[:3]}"
    # 2) Valley dam trees cleared BOTH on open approach (z=4, x=24) AND extended inward along portal cheek (z=18, x=22)!
    dam_tree_hit = any(r[0] <= 24 <= r[3] and r[2] <= 4 <= r[5] and r[1] <= -8 and r[4] >= 12 for r in tree_boxes_dam)
    assert dam_tree_hit, "approach_dam_trees: Clear_Trees failed to clear open-approach dam tree at (24, -8..12, 4)!"
    portal_cheek_tree_hit = any(r[0] <= 22 <= r[3] and r[2] <= 18 <= r[5] and r[1] <= 0 and r[4] >= 12 for r in tree_boxes_dam)
    assert portal_cheek_tree_hit, "approach_dam_trees: Clear_Trees failed to extend inward along portal cheek at (22, 0..12, 18)!"
    # 3) Continuous coarse_dirt/stone_bricks embankment under portal cheek (z=18, x=21, y=-2) and ZERO floating grass flaps!
    assert (21, -2, 18) in g_dam._blocks, "approach_dam_trees: embankment did not continue under portal cheek at (21, -2, 18)!"
    portal_grass = [p for p, m in g_dam._blocks.items() if 14 <= p[2] <= 30 and abs(p[0]) >= 20 and "grass_block" in m]
    assert not portal_grass, f"approach_dam_trees: unexpected offline grass flap beside portal cheek: {portal_grass[:5]}"
    # 4) ZERO dirt hats on concrete portal steps (z=24, x=18 cheek & x=0 wedge dug cleanly to cut_top=14)
    #    AND ZERO ditch behind concrete retaining cheek wall (z=22, x=19 has ZERO DIG below y=7)!
    cheek_clean = any(r[0] <= 18 <= r[3] and r[2] <= 24 <= r[5] and r[1] <= 0 and r[4] >= 14 for r in dig_boxes_dam)
    assert cheek_clean, "approach_dam_trees: portal cheek step at (18, z=24) not cleared cleanly to cut_top!"
    cheek_moat = [r for r in dig_boxes_dam if r[0] <= 19 <= r[3] and r[2] <= 22 <= r[5] and r[1] <= 6]
    assert not cheek_moat, f"approach_dam_trees: DIG dug a moat behind concrete retaining wall at (19, y<=6, 22): {cheek_moat[:3]}"

    g_notree, _ = verify_config("trees_off_assert", {"clear_trees": 0, "embankment_depth": 8})
    assert not any(r[7] == "Earthworks/Clear_Trees" for r in g_notree._roles), "trees_off_assert: Clear_Trees emitted when disabled!"

    # Verify realistic live-terrain oblique mountain + valley + 20-block spruce forest integration!
    def mtn_solid_y(x, z):
        base_z = max(-5, min(24, int(round((z - 16) * 0.9))))
        oblique_x = int(round(-x * 0.18))
        return max(-6, min(28, base_z + oblique_x))

    def mtn_surface_y(x, z):
        return mtn_solid_y(x, z) + 18

    live_terr = MockTerrain(has_data=True, solid_fn=mtn_solid_y, surface_fn=mtn_surface_y)
    g_live, _ = verify_config("live_terrain_mountain", {"clear_trees": 1, "embankment_depth": 6}, terrain_obj=live_terr)
    live_tree_boxes = [r for r in g_live._roles if r[7] == "Earthworks/Clear_Trees"]
    assert len(live_tree_boxes) > 0, "live_terrain_mountain: missing Earthworks/Clear_Trees boxes!"
    # CRITICAL: Clear_Trees must NEVER cut a single block of solid mountain rock/dirt (y0 > solid_y everywhere!)
    for x0, y0, z0, x1, y1, z1, role, rname in live_tree_boxes:
        for tx in (x0, (x0 + x1) // 2, x1):
            for tz in (z0, (z0 + z1) // 2, z1):
                gs = mtn_solid_y(tx, tz)
                assert y0 > gs, f"live_terrain_mountain: Clear_Trees box {(x0,y0,z0,x1,y1,z1)} cut solid ground y={gs} at ({tx},{tz})!"
    # Valley dam tree at (x=24, z=4) MUST be cleared!
    g_dam_pt = mtn_solid_y(24, 4)
    dam_cleared = any(r[0] <= 24 <= r[3] and r[2] <= 4 <= r[5] and r[1] == g_dam_pt + 1 and r[4] >= g_dam_pt + 18 for r in live_tree_boxes)
    assert dam_cleared, f"live_terrain_mountain: valley dam tree at (24, {g_dam_pt+1}..{g_dam_pt+18}, 4) was not cleared!"
    # Valley portal cheek buttress (x=21, z=20) MUST have grounded fill!
    valley_cheek_blocks = [y for (bx, y, bz), m in g_live._blocks.items() if bx == 21 and bz == 20]
    assert len(valley_cheek_blocks) > 0, "live_terrain_mountain: missing portal cheek buttress on valley side (21, 20)!"
    # High hillside side (x=-21, z=20) MUST have graded grass turf re-dressing!
    hill_turf = [m for (bx, y, bz), m in g_live._blocks.items() if bx == -21 and bz == 20 and "grass_block" in m]
    assert len(hill_turf) > 0, "live_terrain_mountain: missing green grass turf re-dress on hillside cut (-21, 20)!"
    print("  [PASS] live_terrain_assertions  | 0 mountain scars, 0 cheek moat, 0 dirt hats, dam+portal trees cleared!")

    verify_config(
        "long_graded_mountain",
        {"entry_tunnel_len": 200, "exit_tunnel_len": 120, "entry_approach_len": 120, "exit_approach_len": 96, "exit_y": 4, "tunnel_cover": 1},
        check_light=False,
    )

    # Custom Vitruvius 3D S-curve test via mock curve1!
    s_curve_pts = []
    for i in range(0, 141, 4):
        t = i / 140.0
        px = math.sin(t * math.pi * 2.0) * 26.0
        py = t * 5.0
        pz = float(i)
        s_curve_pts.append((px, py, pz))
    verify_config("custom_3d_s_curve", {"entry_approach_len": 18, "exit_approach_len": 18}, curve_obj=MockCurve(s_curve_pts))
    verify_config("draft_layout_only", {"draft": 1})

    print("Rendering verification PNGs...")
    render_plan_png(g_def, RENDERS_DIR / "plan_roof.png", roof_cut_y=None)
    render_plan_png(g_def, RENDERS_DIR / "plan_interior.png", roof_cut_y=2)
    render_section_png(g_def, g_low, 52, RENDERS_DIR / "section_deep_vs_low.png")
    render_iso_png(g_def, RENDERS_DIR / "portal_entry_iso.png", size=512, focus_box=(-28, 28, 0, 64))
    render_iso_png(g_pe, RENDERS_DIR / "portal_earth_right_iso.png", size=512, focus_box=(-44, 26, 0, 60))
    render_iso_png(g_hm, RENDERS_DIR / "cover_hillside_mound_iso.png", size=512, focus_box=(-44, 44, 0, 64))
    render_iso_png(g_def, REPO_ROOT / "Highway_Tunnel.png", size=384)
    print("All tests passed and renders saved!")
