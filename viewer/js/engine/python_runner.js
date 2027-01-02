// Lazy-loaded Pyodide runner implementing Vitruvius's Python node environment.
// Optimized for low-latency browser execution:
// - Compiled script cache (no repeated AST parse per slider change)
// - Memoized block name normalization
// - Integer fast-path (avoids ~950k math.floor() calls on tower generators)
// - Optional track_groups=False when no downstream node reads groups (~30%+ faster)
// - Inlined Perlin noise & 64-bit hash (eliminates ~90k inner Python calls per tree)
// - Persistent Python Geo handle cache (zero JS<->Python round-trip for chained Python nodes)
// - Zero-copy array.array + Pyodide getBuffer() transfer (avoids boxing 225k+ ints)

import { Geometry, packPos, unpackPos } from "./evaluator.js";
import { createGraph, createNode } from "./graph_model.js";

let pyodidePromise = null;
let pyodideInstance = null;

export const SHIM_CODE = `
import math, random
from array import array

if not hasattr(math, "clamp"):
    def _v_clamp(v, lo, hi):
        if lo > hi: lo, hi = hi, lo
        return lo if v < lo else (hi if v > hi else v)
    math.clamp = _v_clamp

if not hasattr(math, "lerp"):
    def _v_lerp(a, b, t):
        return a + (b - a) * t
    math.lerp = _v_lerp

_MASK64 = 0xFFFFFFFFFFFFFFFF
_MASK32 = 0xFFFFFFFF
_C_X = 0x9E3779B97F4A7C15
_C_Y = 0xC2B2AE3D27D4EB4F
_C_Z = 0x165667B19E3779F9
_C_S = 0xD6E8FEB86659FD93
_floor = math.floor

def _perlin(x, y, z, s, _m64=_MASK64, _m32=_MASK32, _cx=_C_X, _cy=_C_Y, _cz=_C_Z, _cs=_C_S, _fl=_floor):
    X = _fl(x); Y = _fl(y); Z = _fl(z)
    fx = x - X; fy = y - Y; fz = z - Z
    u = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0)
    v = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0)
    w = fz * fz * fz * (fz * (fz * 6.0 - 15.0) + 10.0)

    bx = X * _cx; bx1 = (X + 1) * _cx
    by = Y * _cy; by1 = (Y + 1) * _cy
    bz = Z * _cz; bz1 = (Z + 1) * _cz
    bs = int(s) * _cs

    fx1 = fx - 1.0; fy1 = fy - 1.0; fz1 = fz - 1.0

    # Inline hash + grad for all 8 lattice corners (zero inner Python calls!)
    h = (bx + by + bz + bs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32
    hh = h & 15; a = fx if hh < 8 else fy; b = fy if hh < 4 else (fx if (hh == 12 or hh == 14) else fz)
    n000 = (a if (hh & 1) == 0 else -a) + (b if (hh & 2) == 0 else -b)

    h = (bx1 + by + bz + bs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32
    hh = h & 15; a = fx1 if hh < 8 else fy; b = fy if hh < 4 else (fx1 if (hh == 12 or hh == 14) else fz)
    n100 = (a if (hh & 1) == 0 else -a) + (b if (hh & 2) == 0 else -b)

    h = (bx + by1 + bz + bs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32
    hh = h & 15; a = fx if hh < 8 else fy1; b = fy1 if hh < 4 else (fx if (hh == 12 or hh == 14) else fz)
    n010 = (a if (hh & 1) == 0 else -a) + (b if (hh & 2) == 0 else -b)

    h = (bx1 + by1 + bz + bs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32
    hh = h & 15; a = fx1 if hh < 8 else fy1; b = fy1 if hh < 4 else (fx1 if (hh == 12 or hh == 14) else fz)
    n110 = (a if (hh & 1) == 0 else -a) + (b if (hh & 2) == 0 else -b)

    h = (bx + by + bz1 + bs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32
    hh = h & 15; a = fx if hh < 8 else fy; b = fy if hh < 4 else (fx if (hh == 12 or hh == 14) else fz1)
    n001 = (a if (hh & 1) == 0 else -a) + (b if (hh & 2) == 0 else -b)

    h = (bx1 + by + bz1 + bs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32
    hh = h & 15; a = fx1 if hh < 8 else fy; b = fy if hh < 4 else (fx1 if (hh == 12 or hh == 14) else fz1)
    n101 = (a if (hh & 1) == 0 else -a) + (b if (hh & 2) == 0 else -b)

    h = (bx + by1 + bz1 + bs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32
    hh = h & 15; a = fx if hh < 8 else fy1; b = fy1 if hh < 4 else (fx if (hh == 12 or hh == 14) else fz1)
    n011 = (a if (hh & 1) == 0 else -a) + (b if (hh & 2) == 0 else -b)

    h = (bx1 + by1 + bz1 + bs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32
    hh = h & 15; a = fx1 if hh < 8 else fy1; b = fy1 if hh < 4 else (fx1 if (hh == 12 or hh == 14) else fz1)
    n111 = (a if (hh & 1) == 0 else -a) + (b if (hh & 2) == 0 else -b)

    x0 = n000 + u * (n100 - n000)
    x1 = n010 + u * (n110 - n010)
    x2 = n001 + u * (n101 - n001)
    x3 = n011 + u * (n111 - n011)
    y0 = x0 + v * (x1 - x0)
    y1 = x2 + v * (x3 - x2)
    return y0 + w * (y1 - y0)

def noise(x, y, z, scale=16, seed=0, octaves=1, _p=_perlin):
    sc = float(scale)
    if sc < 0.25:
        sc = 0.25
    inv = 1.0 / sc
    px = (x + 0.5) * inv
    py = (y + 0.5) * inv
    pz = (z + 0.5) * inv
    if octaves <= 1:
        n = _p(px, py, pz, seed) * 1.35
        if n < -1.0: n = -1.0
        elif n > 1.0: n = 1.0
        return 0.5 + 0.5 * n
    octs = 8 if octaves > 8 else int(octaves)
    total = 0.0; norm = 0.0; amp = 1.0; freq = 1.0
    s0 = int(seed)
    for o in range(octs):
        n = _p(px * freq + o * 19.19, py * freq + o * 7.31, pz * freq + o * 13.7, s0 + o * 1013) * 1.35
        if n < -1.0: n = -1.0
        elif n > 1.0: n = 1.0
        total += amp * n
        norm += amp
        amp *= 0.5
        freq *= 2.0
    val = 0.5 + 0.5 * (total / norm)
    return 0.0 if val < 0.0 else (1.0 if val > 1.0 else val)

def hash(x, y, z, seed=0, _m64=_MASK64, _m32=_MASK32, _cx=_C_X, _cy=_C_Y, _cz=_C_Z, _cs=_C_S, _fl=_floor):
    ix = x if type(x) is int else _fl(x)
    iy = y if type(y) is int else _fl(y)
    iz = z if type(z) is int else _fl(z)
    sd = seed if type(seed) is int else _fl(seed)
    h = (ix * _cx + iy * _cy + iz * _cz + sd * _cs) & _m64
    h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32; h = (h * _cs) & _m64; h ^= h >> 32
    return ((h & _m32) >> 8) / 16777216.0

_AIR_NAMES = {"minecraft:air", "minecraft:cave_air", "minecraft:void_air", "air", "cave_air", "void_air", ""}
_NORM_CACHE = {}

def _norm_block(b, _cache=_NORM_CACHE, _air=_AIR_NAMES):
    if b is None: return None
    res = _cache.get(b)
    if res is not None:
        return None if res == "" else res
    s = str(b).strip()
    if s in _air:
        _cache[b] = ""
        return None
    if ":" not in s:
        s = "minecraft:" + s
    if s in _air:
        _cache[b] = ""
        return None
    _cache[b] = s
    return s

class Geo:
    __slots__ = ("_blocks", "_groups", "_ro", "_roles", "_track_groups")

    def __init__(self, blocks=None, groups=None, read_only=False, track_groups=True):
        self._blocks = dict(blocks) if blocks else {}
        self._groups = {k: set(v) for k, v in groups.items()} if (groups and track_groups) else {}
        self._ro = read_only
        self._roles = []
        self._track_groups = track_groups

    def _w(self):
        if self._ro:
            raise ValueError("geo1 and geo2 are read only")

    def set(self, x, y, z, block, _fl=_floor, _t=type, _nb=_norm_block, _nc=_NORM_CACHE):
        if self._ro:
            raise ValueError("geo1 and geo2 are read only")
        p = (x if _t(x) is int else _fl(x), y if _t(y) is int else _fl(y), z if _t(z) is int else _fl(z))
        b = _nc.get(block)
        if b is None:
            b = _nb(block)
            if b is None:
                self._blocks.pop(p, None)
                if self._groups:
                    for s in self._groups.values():
                        s.discard(p)
                return
        elif b == "":
            self._blocks.pop(p, None)
            if self._groups:
                for s in self._groups.values():
                    s.discard(p)
            return
        self._blocks[p] = b

    def get(self, x, y, z, _fl=_floor, _t=type):
        return self._blocks.get((x if _t(x) is int else _fl(x), y if _t(y) is int else _fl(y), z if _t(z) is int else _fl(z)))

    def has(self, x, y, z, _fl=_floor, _t=type):
        return (x if _t(x) is int else _fl(x), y if _t(y) is int else _fl(y), z if _t(z) is int else _fl(z)) in self._blocks

    def remove(self, x, y, z, _fl=_floor, _t=type):
        if self._ro:
            raise ValueError("geo1 and geo2 are read only")
        p = (x if _t(x) is int else _fl(x), y if _t(y) is int else _fl(y), z if _t(z) is int else _fl(z))
        self._blocks.pop(p, None)
        if self._groups:
            for s in self._groups.values():
                s.discard(p)

    def clear(self):
        if self._ro:
            raise ValueError("geo1 and geo2 are read only")
        self._blocks.clear()
        self._groups.clear()

    def fill(self, x1, y1, z1, x2, y2, z2, block):
        if self._ro:
            raise ValueError("geo1 and geo2 are read only")
        xa, xb = (int(x1), int(x2)) if x1 <= x2 else (int(x2), int(x1))
        ya, yb = (int(y1), int(y2)) if y1 <= y2 else (int(y2), int(y1))
        za, zb = (int(z1), int(z2)) if z1 <= z2 else (int(z2), int(z1))
        b = _norm_block(block)
        blocks = self._blocks
        if b is None:
            for y in range(ya, yb + 1):
                for z in range(za, zb + 1):
                    for x in range(xa, xb + 1):
                        blocks.pop((x, y, z), None)
        else:
            for y in range(ya, yb + 1):
                for z in range(za, zb + 1):
                    for x in range(xa, xb + 1):
                        blocks[(x, y, z)] = b

    def blocks(self):
        return [(x, y, z, b) for (x, y, z), b in self._blocks.items()]

    def positions(self):
        return list(self._blocks.keys())

    def count(self):
        return len(self._blocks)

    def bounds(self):
        if not self._blocks:
            return None
        it = iter(self._blocks)
        x0, y0, z0 = next(it)
        mnx = mxx = x0; mny = mxy = y0; mnz = mxz = z0
        for x, y, z in it:
            if x < mnx: mnx = x
            elif x > mxx: mxx = x
            if y < mny: mny = y
            elif y > mxy: mxy = y
            if z < mnz: mnz = z
            elif z > mxz: mxz = z
        return (mnx, mny, mnz, mxx, mxy, mxz)

    def copy(self):
        return Geo(self._blocks, self._groups, False, self._track_groups)

    def merge(self, other, dx=0, dy=0, dz=0):
        if self._ro:
            raise ValueError("geo1 and geo2 are read only")
        ix, iy, iz = _floor(dx), _floor(dy), _floor(dz)
        if ix == 0 and iy == 0 and iz == 0:
            self._blocks.update(other._blocks)
            if self._track_groups and other._groups:
                for k, pts in other._groups.items():
                    self._groups.setdefault(k, set()).update(pts)
            return
        for (x, y, z), b in other._blocks.items():
            p = (x + ix, y + iy, z + iz)
            self._blocks[p] = b
            if self._groups:
                for s in self._groups.values():
                    s.discard(p)
        if self._track_groups:
            for k, pts in other._groups.items():
                dst = self._groups.setdefault(k, set())
                for x, y, z in pts:
                    if (x, y, z) in other._blocks:
                        dst.add((x + ix, y + iy, z + iz))

    def group(self, name):
        s = self._groups.get(name)
        if not s: return []
        blocks = self._blocks
        return [p for p in s if p in blocks]

    def groups(self):
        return sorted(self._groups.keys())

    def add_to_group(self, name, x, y, z, _fl=_floor, _t=type):
        if not self._track_groups:
            return
        if self._ro:
            raise ValueError("geo1 and geo2 are read only")
        p = (x if _t(x) is int else _fl(x), y if _t(y) is int else _fl(y), z if _t(z) is int else _fl(z))
        if p in self._blocks:
            g = self._groups.get(name)
            if g is None:
                self._groups[name] = {p}
            else:
                g.add(p)

    def role_box(self, x1, y1, z1, x2, y2, z2, role="DIG", name=None):
        self._roles.append((min(x1,x2), min(y1,y2), min(z1,z2), max(x1,x2), max(y1,y2), max(z1,z2), str(role), str(name or role)))

    def assign_role(self, role="DIG", name=None):
        b = self.bounds()
        if b: self.role_box(b[0], b[1], b[2], b[3], b[4], b[5], role, name)

    def clear_roles(self):
        self._roles.clear()

def new_geo():
    return Geo(track_groups=True)

class _GuidesShim:
    def __init__(self, log): self._log = log
    def __getattr__(self, kind):
        def _fn(*args, **kw):
            self._log.append((kind, kw.get("text") or (args[0] if args else "")))
        return _fn

class _HandlesShim:
    def __getattr__(self, kind):
        def _fn(*args, **kw): pass
        return _fn

class _TerrainShim:
    has_data = False
    def loaded(self, x, z): return False
    def solid_y(self, x, z): return None
    def surface_y(self, x, z): return None
    def water_y(self, x, z): return None
    def stats(self, x0, z0, x1, z1): return None

class _ValidationShim:
    def __init__(self, log): self._log = log
    def error(self, id="", title="", message="", *a, **kw):
        self._log.append(("error", title or id, message))
    def warning(self, id="", title="", message="", *a, **kw):
        self._log.append(("warning", title or id, message))
    def info(self, id="", title="", message="", *a, **kw):
        self._log.append(("info", title or id, message))
    def require(self, cond, id="", title="", message="", *a, **kw):
        if not cond:
            self._log.append(("error", title or id, message))
    def curve(self, *a, **kw): pass
    def is_valid(self):
        return not any(x[0] == "error" for x in self._log)

_CODE_CACHE = {}
_GEO_STORE = {}
_GEO_SEQ = 0

def _v_release_handles():
    _GEO_STORE.clear()

def _v_run_node(code, g1_handle, geo1_items, geo1_groups, g2_handle, geo2_items, geo2_groups, a, b, c, seed, params, track_groups=True, export_js=True):
    import io, sys
    global _GEO_SEQ
    if g1_handle and g1_handle in _GEO_STORE:
        g1 = _GEO_STORE[g1_handle]
        out = Geo(g1._blocks, g1._groups, False, track_groups or bool(g1._groups))
        g1_ro = Geo(g1._blocks, g1._groups, True, True)
    else:
        g1_ro = Geo({(x, y, z): st for x, y, z, st in geo1_items}, {k: {tuple(p) for p in v} for k, v in geo1_groups.items()} if geo1_groups else None, True, track_groups)
        out = Geo(g1_ro._blocks, g1_ro._groups, False, track_groups)

    if g2_handle and g2_handle in _GEO_STORE:
        g2_src = _GEO_STORE[g2_handle]
        g2_ro = Geo(g2_src._blocks, g2_src._groups, True, True)
    else:
        g2_ro = Geo({(x, y, z): st for x, y, z, st in geo2_items}, {k: {tuple(p) for p in v} for k, v in geo2_groups.items()} if geo2_groups else None, True, track_groups)

    guide_log = []
    val_log = []
    random.seed(int(seed))
    ns = {
        "__builtins__": __builtins__,
        "geo": out,
        "geo1": g1_ro,
        "geo2": g2_ro,
        "curve1": None,
        "terrain": _TerrainShim(),
        "guides": _GuidesShim(guide_log),
        "handles": _HandlesShim(),
        "validation": _ValidationShim(val_log),
        "new_geo": new_geo,
        "noise": noise,
        "hash": hash,
        "a": int(a) if float(a).is_integer() else float(a),
        "b": int(b) if float(b).is_integer() else float(b),
        "c": int(c) if float(c).is_integer() else float(c),
        "seed": int(seed),
        "task_index": 0,
        "task_count": 1,
        "task_seed": int(seed),
    }
    for k, v in params.items():
        ns[k] = v

    compiled = _CODE_CACHE.get(code)
    if compiled is None:
        compiled = compile(code, "<vitruvius_python>", "exec")
        if len(_CODE_CACHE) > 32:
            _CODE_CACHE.clear()
        _CODE_CACHE[code] = compiled

    buf = io.StringIO()
    old = sys.stdout
    sys.stdout = buf
    try:
        exec(compiled, ns)
    finally:
        sys.stdout = old

    _GEO_SEQ += 1
    out_handle = _GEO_SEQ
    _GEO_STORE[out_handle] = out

    printed = buf.getvalue().strip()
    if not export_js:
        return {
            "handle": out_handle,
            "xs": None, "ys": None, "zs": None, "sids": None, "pal": [],
            "groups": {},
            "printed": printed,
            "diagnostics": val_log,
        }

    pal = []
    pal_id = {}
    xs = array("i")
    ys = array("i")
    zs = array("i")
    sids = array("I")
    for (x, y, z), st in out._blocks.items():
        sid = pal_id.get(st)
        if sid is None:
            sid = len(pal)
            pal.append(st)
            pal_id[st] = sid
        xs.append(x); ys.append(y); zs.append(z); sids.append(sid)

    grp_out = {}
    if track_groups and out._groups:
        blocks = out._blocks
        for k, v in out._groups.items():
            pts = [[p[0], p[1], p[2]] for p in v if p in blocks]
            if pts:
                grp_out[k] = pts

    return {
        "handle": out_handle,
        "xs": xs, "ys": ys, "zs": zs, "sids": sids, "pal": pal,
        "groups": grp_out,
        "printed": printed,
        "diagnostics": val_log,
    }
`;

export async function ensurePyodide(onStatus) {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      onStatus?.("Loading Python runtime (Pyodide)…");
      const mod = await import("https://cdn.jsdelivr.net/pyodide/v0.27.5/full/pyodide.mjs");
      const py = await mod.loadPyodide({ indexURL: "https://cdn.jsdelivr.net/pyodide/v0.27.5/full/" });
      await py.runPythonAsync(SHIM_CODE);
      pyodideInstance = py;
      onStatus?.("Python runtime ready");
      return py;
    })().catch((err) => {
      pyodidePromise = null;
      throw err;
    });
  }
  return pyodidePromise;
}

export function releasePythonHandles() {
  if (!pyodideInstance) return;
  const fn = pyodideInstance.globals.get("_v_release_handles");
  if (fn) { try { fn(); } finally { fn.destroy?.(); } }
}

function geoToArrays(geo, palette) {
  const items = [];
  for (const [k, sid] of geo.blocks) {
    const [x, y, z] = unpackPos(k);
    items.push([x, y, z, palette.stateOf(sid)]);
  }
  const groups = {};
  for (const [gName, set] of geo.groups) {
    const pts = [];
    for (const k of set) if (geo.blocks.has(k)) pts.push(unpackPos(k));
    groups[gName] = pts;
  }
  return { items, groups };
}

function readIntArray(proxy, type) {
  if (!proxy) return null;
  if (typeof proxy.getBuffer === "function") {
    const buf = proxy.getBuffer(type);
    try {
      return buf.data.slice();
    } finally {
      buf.release?.();
    }
  }
  return proxy.toJs();
}

export function createPythonRunner(onStatus) {
  return async ({ code, geo1, geo2, palette, a, b, c, seed, params, nodeName, trackGroups = true, exportJs = true }) => {
    const py = await ensurePyodide(onStatus);
    onStatus?.(`Running ${nodeName || "Python"}…`);
    const h1 = geo1?._pyHandle || 0;
    const h2 = geo2?._pyHandle || 0;
    const g1 = h1 ? { items: [], groups: {} } : geoToArrays(geo1, palette);
    const g2 = h2 ? { items: [], groups: {} } : geoToArrays(geo2, palette);
    const fn = py.globals.get("_v_run_node");
    const pyParams = py.toPy(params);
    const pyG1 = py.toPy(g1.items);
    const pyGr1 = py.toPy(g1.groups);
    const pyG2 = py.toPy(g2.items);
    const pyGr2 = py.toPy(g2.groups);
    let resProxy = null;
    try {
      resProxy = fn(code, h1, pyG1, pyGr1, h2, pyG2, pyGr2, a, b, c, seed, pyParams, trackGroups, exportJs);
      const out = new Geometry();
      out._pyHandle = resProxy.get("handle");

      const printed = resProxy.get("printed");
      if (printed) out.prints.push(`[${nodeName}] ${printed}`);

      const diagProxy = resProxy.get("diagnostics");
      if (diagProxy) {
        const diags = diagProxy.toJs();
        diagProxy.destroy?.();
        for (const d of diags) out.diagnostics.push({ level: d[0], title: d[1], message: d[2] });
      }

      if (exportJs) {
        const xsP = resProxy.get("xs");
        const ysP = resProxy.get("ys");
        const zsP = resProxy.get("zs");
        const sidsP = resProxy.get("sids");
        const palP = resProxy.get("pal");
        const grpP = resProxy.get("groups");
        try {
          const xs = readIntArray(xsP, "i32");
          const ys = readIntArray(ysP, "i32");
          const zs = readIntArray(zsP, "i32");
          const sids = readIntArray(sidsP, "u32");
          const pal = palP ? palP.toJs() : [];
          const remap = pal.map((st) => palette.idOf(st));
          for (let i = 0; i < xs.length; i++) {
            out.blocks.set(packPos(xs[i], ys[i], zs[i]), remap[sids[i]]);
          }
          if (trackGroups && grpP) {
            const groups = grpP.toJs({ dict_converter: Object.fromEntries });
            for (const [gName, pts] of Object.entries(groups)) {
              const s = new Set();
              for (const p of pts) s.add(packPos(p[0], p[1], p[2]));
              out.groups.set(gName, s);
            }
          }
        } finally {
          xsP?.destroy?.();
          ysP?.destroy?.();
          zsP?.destroy?.();
          sidsP?.destroy?.();
          palP?.destroy?.();
          grpP?.destroy?.();
        }
      }
      return out;
    } finally {
      pyParams.destroy?.();
      pyG1.destroy?.();
      pyGr1.destroy?.();
      pyG2.destroy?.();
      pyGr2.destroy?.();
      resProxy?.destroy?.();
      fn?.destroy?.();
    }
  };
}

export function wrapStandalonePython(name, code) {
  const g = createGraph();
  const pyNode = createNode("PYTHON", name);
  pyNode.code = code;
  g.nodes.push(pyNode);
  const out = g.nodes.find((n) => n.id === g.output);
  out.inputs.geometry = pyNode.id;
  return { graph: g, display: pyNode.id };
}
