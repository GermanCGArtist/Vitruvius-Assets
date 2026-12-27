// Lazy-loaded Pyodide runner implementing Vitruvius's Python node environment (geo, noise, hash, math.lerp/clamp, guides, handles, validation)
// Works cleanly inside ES-module Web Workers (dynamic import of pyodide.mjs) and main-thread fallback.

import { Geometry, packPos, unpackPos } from "./evaluator.js";
import { createGraph, createNode } from "./graph_model.js";

let pyodidePromise = null;

export const SHIM_CODE = `
import math, random

# Vitruvius math extensions (used by custom_tree_generator.py etc.)
if not hasattr(math, "clamp"):
    def _v_clamp(v, lo, hi):
        if lo > hi: lo, hi = hi, lo
        return lo if v < lo else (hi if v > hi else v)
    math.clamp = _v_clamp

if not hasattr(math, "lerp"):
    def _v_lerp(a, b, t):
        return a + (b - a) * t
    math.lerp = _v_lerp

# Bit-exact port of Noise.java hash/unit/perlin in pure Python (zero WASM-JS bridge overhead!)
_MASK64 = 0xFFFFFFFFFFFFFFFF
_MASK32 = 0xFFFFFFFF
_C_X = 0x9E3779B97F4A7C15
_C_Y = 0xC2B2AE3D27D4EB4F
_C_Z = 0x165667B19E3779F9
_C_S = 0xD6E8FEB86659FD93

def _i32(x):
    x &= _MASK32
    return x - 0x100000000 if x & 0x80000000 else x

def _nhash(x, y, z, s):
    h = (int(x) * _C_X + int(y) * _C_Y + int(z) * _C_Z + int(s) * _C_S) & _MASK64
    h ^= (h >> 32)
    h = (h * _C_S) & _MASK64
    h ^= (h >> 32)
    h = (h * _C_S) & _MASK64
    h ^= (h >> 32)
    return _i32(h)

def _nunit(h):
    return ((h & _MASK32) >> 8) / 16777216.0

def _fade(t):
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)

def _grad(h, x, y, z):
    hh = h & 15
    u = x if hh < 8 else y
    v = y if hh < 4 else (x if (hh == 12 or hh == 14) else z)
    return (u if (hh & 1) == 0 else -u) + (v if (hh & 2) == 0 else -v)

def _perlin(x, y, z, s):
    X = math.floor(x); Y = math.floor(y); Z = math.floor(z)
    x -= X; y -= Y; z -= Z
    u = _fade(x); v = _fade(y); w = _fade(z)
    a00 = _grad(_nhash(X, Y, Z, s), x, y, z)
    a10 = _grad(_nhash(X+1, Y, Z, s), x-1, y, z)
    a01 = _grad(_nhash(X, Y+1, Z, s), x, y-1, z)
    a11 = _grad(_nhash(X+1, Y+1, Z, s), x-1, y-1, z)
    b00 = _grad(_nhash(X, Y, Z+1, s), x, y, z-1)
    b10 = _grad(_nhash(X+1, Y, Z+1, s), x-1, y, z-1)
    b01 = _grad(_nhash(X, Y+1, Z+1, s), x, y-1, z-1)
    b11 = _grad(_nhash(X+1, Y+1, Z+1, s), x-1, y-1, z-1)
    x0 = a00 + u * (a10 - a00)
    x1 = a01 + u * (a11 - a01)
    x2 = b00 + u * (b10 - b00)
    x3 = b01 + u * (b11 - b01)
    y0 = x0 + v * (x1 - x0)
    y1 = x2 + v * (x3 - x2)
    return y0 + w * (y1 - y0)

def noise(x, y, z, scale=16, seed=0, octaves=1):
    sc = float(scale)
    if not math.isfinite(sc) or sc < 0.25:
        sc = 0.25
    inv = 1.0 / sc
    px = (float(x) + 0.5) * inv
    py = (float(y) + 0.5) * inv
    pz = (float(z) + 0.5) * inv
    octs = max(1, min(8, int(octaves)))
    total = 0.0; norm = 0.0; amp = 1.0; freq = 1.0
    s0 = int(seed)
    for o in range(octs):
        n = _perlin(px * freq + o * 19.19, py * freq + o * 7.31, pz * freq + o * 13.7, s0 + o * 1013) * 1.35
        if n < -1.0: n = -1.0
        elif n > 1.0: n = 1.0
        total += amp * n
        norm += amp
        amp *= 0.5
        freq *= 2.0
    val = 0.5 + 0.5 * (total / norm if norm else 0.0)
    return 0.0 if val < 0.0 else (1.0 if val > 1.0 else val)

def hash(x, y, z, seed=0):
    return _nunit(_nhash(math.floor(x), math.floor(y), math.floor(z), math.floor(seed)))

def _norm_block(b):
    if b is None: return None
    s = str(b).strip()
    if not s: return None
    if ":" not in s: return "minecraft:" + s
    return s

_AIR_NAMES = ("minecraft:air", "minecraft:cave_air", "minecraft:void_air")

class Geo:
    def __init__(self, blocks=None, groups=None, read_only=False):
        self._blocks = dict(blocks) if blocks else {}
        self._groups = {k: set(v) for k, v in groups.items()} if groups else {}
        self._ro = read_only
        self._roles = []

    def _w(self):
        if self._ro:
            raise ValueError("geo1 and geo2 are read only")

    def set(self, x, y, z, block):
        self._w()
        p = (math.floor(x), math.floor(y), math.floor(z))
        b = _norm_block(block)
        if b is None or b in _AIR_NAMES:
            self._blocks.pop(p, None)
            if self._groups:
                for s in self._groups.values():
                    s.discard(p)
        else:
            self._blocks[p] = b

    def get(self, x, y, z):
        return self._blocks.get((math.floor(x), math.floor(y), math.floor(z)))

    def has(self, x, y, z):
        return (math.floor(x), math.floor(y), math.floor(z)) in self._blocks

    def remove(self, x, y, z):
        self._w()
        p = (math.floor(x), math.floor(y), math.floor(z))
        self._blocks.pop(p, None)
        if self._groups:
            for s in self._groups.values():
                s.discard(p)

    def clear(self):
        self._w()
        self._blocks.clear()
        self._groups.clear()

    def fill(self, x1, y1, z1, x2, y2, z2, block):
        self._w()
        xa, xb = (int(x1), int(x2)) if x1 <= x2 else (int(x2), int(x1))
        ya, yb = (int(y1), int(y2)) if y1 <= y2 else (int(y2), int(y1))
        za, zb = (int(z1), int(z2)) if z1 <= z2 else (int(z2), int(z1))
        b = _norm_block(block)
        blocks = self._blocks
        if b is None or b in _AIR_NAMES:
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
        return Geo(self._blocks, self._groups, False)

    def merge(self, other, dx=0, dy=0, dz=0):
        self._w()
        ix, iy, iz = math.floor(dx), math.floor(dy), math.floor(dz)
        for (x, y, z), b in other._blocks.items():
            p = (x + ix, y + iy, z + iz)
            self._blocks[p] = b
            if self._groups:
                for s in self._groups.values():
                    s.discard(p)
        for k, pts in other._groups.items():
            dst = self._groups.setdefault(k, set())
            for x, y, z in pts:
                if (x, y, z) in other._blocks:
                    dst.add((x + ix, y + iy, z + iz))

    def group(self, name):
        s = self._groups.get(name)
        if not s: return []
        return [p for p in s if p in self._blocks]

    def groups(self):
        return sorted(self._groups.keys())

    def add_to_group(self, name, x, y, z):
        self._w()
        p = (math.floor(x), math.floor(y), math.floor(z))
        if p in self._blocks:
            self._groups.setdefault(name, set()).add(p)

    def role_box(self, x1, y1, z1, x2, y2, z2, role="DIG", name=None):
        self._roles.append((min(x1,x2), min(y1,y2), min(z1,z2), max(x1,x2), max(y1,y2), max(z1,z2), str(role), str(name or role)))

    def assign_role(self, role="DIG", name=None):
        b = self.bounds()
        if b: self.role_box(b[0], b[1], b[2], b[3], b[4], b[5], role, name)

    def clear_roles(self):
        self._roles.clear()

def new_geo():
    return Geo()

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

def _v_run_node(code, geo1_items, geo1_groups, geo2_items, geo2_groups, a, b, c, seed, params):
    import io, sys
    g1 = Geo({(x, y, z): st for x, y, z, st in geo1_items}, {k: {tuple(p) for p in v} for k, v in geo1_groups.items()}, True)
    g2 = Geo({(x, y, z): st for x, y, z, st in geo2_items}, {k: {tuple(p) for p in v} for k, v in geo2_groups.items()}, True)
    out = g1.copy()
    guide_log = []
    val_log = []
    random.seed(int(seed))
    ns = {
        "__builtins__": __builtins__,
        "geo": out,
        "geo1": g1,
        "geo2": g2,
        "curve1": None,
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
    buf = io.StringIO()
    old = sys.stdout
    sys.stdout = buf
    try:
        exec(compile(code, "<vitruvius_python>", "exec"), ns)
    finally:
        sys.stdout = old
    # Intern strings inside Python & emit compact parallel lists (much faster JS transfer!)
    pal = []
    pal_id = {}
    xs, ys, zs, sids = [], [], [], []
    for (x, y, z), st in out._blocks.items():
        sid = pal_id.get(st)
        if sid is None:
            sid = len(pal)
            pal.append(st)
            pal_id[st] = sid
        xs.append(x); ys.append(y); zs.append(z); sids.append(sid)
    grp_out = {k: [[p[0], p[1], p[2]] for p in v if p in out._blocks] for k, v in out._groups.items()}
    return {
        "xs": xs, "ys": ys, "zs": zs, "sids": sids, "pal": pal,
        "groups": grp_out,
        "printed": buf.getvalue().strip(),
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
      onStatus?.("Python runtime ready");
      return py;
    })().catch((err) => {
      pyodidePromise = null;
      throw err;
    });
  }
  return pyodidePromise;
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

export function createPythonRunner(onStatus) {
  return async ({ code, geo1, geo2, palette, a, b, c, seed, params, nodeName }) => {
    const py = await ensurePyodide(onStatus);
    onStatus?.(`Running ${nodeName || "Python"}…`);
    const g1 = geoToArrays(geo1, palette);
    const g2 = geoToArrays(geo2, palette);
    const fn = py.globals.get("_v_run_node");
    const pyParams = py.toPy(params);
    const pyG1 = py.toPy(g1.items);
    const pyGr1 = py.toPy(g1.groups);
    const pyG2 = py.toPy(g2.items);
    const pyGr2 = py.toPy(g2.groups);
    let resProxy;
    try {
      resProxy = fn(code, pyG1, pyGr1, pyG2, pyGr2, a, b, c, seed, pyParams);
      const res = resProxy.toJs({ dict_converter: Object.fromEntries });
      const out = new Geometry();
      const xs = res.xs, ys = res.ys, zs = res.zs, sids = res.sids, pal = res.pal;
      const remap = pal.map((st) => palette.idOf(st));
      for (let i = 0; i < xs.length; i++) {
        out.blocks.set(packPos(xs[i], ys[i], zs[i]), remap[sids[i]]);
      }
      if (res.groups) {
        for (const [gName, pts] of Object.entries(res.groups)) {
          const s = new Set();
          for (const p of pts) s.add(packPos(p[0], p[1], p[2]));
          out.groups.set(gName, s);
        }
      }
      if (res.printed) out.prints.push(`[${nodeName}] ${res.printed}`);
      if (res.diagnostics) {
        for (const d of res.diagnostics) out.diagnostics.push({ level: d[0], title: d[1], message: d[2] });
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
