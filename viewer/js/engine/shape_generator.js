// Exact JS port of Vitruvius Shapes.java and ShapeGenerator.java

const EPS = 1e-9;
const FAR = 30000;

function sq(d) { return d * d; }
function off(c, size) { return c + 0.5 - size / 2; }
function ellipse(a, sa, b, sb) { return sq(off(a, sa) / (sa / 2)) + sq(off(b, sb) / (sb / 2)); }
function topFrac(topSize, baseSize) { return Math.min(1, topSize / baseSize); }

function frame(t, x, y, z, sx, sy, sz) {
  let near = 0;
  if (x < t || x >= sx - t) near++;
  if (y < t || y >= sy - t) near++;
  if (z < t || z >= sz - t) near++;
  return near >= 2;
}

function torus(p, u, v, w, su, sv, sw) {
  const ringU = su / 2 - p / 2, ringV = sv / 2 - p / 2;
  const du = off(u, su), dv = off(v, sv), dw = off(w, sw);
  if (ringU <= 0 || ringV <= 0) return sq(du / (su / 2)) + sq(dv / (sv / 2)) + sq(dw / (sw / 2)) <= 1 + EPS;
  const d = Math.sqrt(sq(du / ringU) + sq(dv / ringV));
  const planar = d < 1e-9 ? Math.min(ringU, ringV) : Math.hypot(du * (1 - 1 / d), dv * (1 - 1 / d));
  return sq(planar / (p / 2)) + sq(dw / (sw / 2)) <= 1 + EPS;
}

function tube(p, u, su, v, sv) {
  if (ellipse(u, su, v, sv) > 1 + EPS) return false;
  const iu = su / 2 - p, iv = sv / 2 - p;
  if (iu <= 0 || iv <= 0) return true;
  return sq(off(u, su) / iu) + sq(off(v, sv) / iv) >= 1;
}

function arch(p, a, sa, h, sh) {
  const rx = sa / 2, ry = sh;
  const dx = off(a, sa), dy = h + 0.5;
  if (sq(dx / rx) + sq(dy / ry) > 1 + EPS) return false;
  const ix = rx - Math.max(1, p), iy = ry - Math.max(1, p);
  if (ix <= 0 || iy <= 0) return true;
  return sq(dx / ix) + sq(dy / iy) >= 1;
}

function grid(s, wd, u, v, w, sw) {
  const lu = u % s < wd, lv = v % s < wd;
  if (sw === 1) return lu || lv;
  const lw = w % s < wd;
  return (lu ? 1 : 0) + (lv ? 1 : 0) + (lw ? 1 : 0) >= 2;
}

function axial(type, p1, p2, u, v, w, su, sv, sw) {
  switch (type) {
    case "DOME": return ellipse(u, su, v, sv) + sq((w + 0.5) / sw) <= 1 + EPS;
    case "CYLINDER": return ellipse(u, su, v, sv) <= 1 + EPS;
    case "CONE": {
      const ku = 1 - (1 - topFrac(p1, su)) * ((w + 0.5) / sw);
      const kv = 1 - (1 - topFrac(p1, sv)) * ((w + 0.5) / sw);
      return sq(off(u, su) / (su / 2 * ku)) + sq(off(v, sv) / (sv / 2 * kv)) <= 1 + EPS;
    }
    case "PYRAMID": {
      const f = (w + 0.5) / sw;
      const ru = Math.max(0.5, su / 2 * (1 - (1 - topFrac(p1, su)) * f));
      const rv = Math.max(0.5, sv / 2 * (1 - (1 - topFrac(p1, sv)) * f));
      return Math.abs(off(u, su)) <= ru + EPS && Math.abs(off(v, sv)) <= rv + EPS;
    }
    case "TORUS": return torus(Math.max(1, p1), u, v, w, su, sv, sw);
    case "TUBE": return tube(Math.max(1, p1), u, su, v, sv);
    case "GRID": return grid(Math.max(1, p1), Math.max(1, p2), u, v, w, sw);
    default: return true;
  }
}

export function inside(type, sx, sy, sz, axis, thickness, p1, p2, x, y, z) {
  switch (type) {
    case "BOX":
    case "PLANE":
    case "CUSTOM":
      return true;
    case "FRAME":
      return frame(thickness, x, y, z, sx, sy, sz);
    case "ELLIPSOID":
      return ellipse(x, sx, y, sy) + sq(off(z, sz) / (sz / 2)) <= 1 + EPS;
    case "ARCH":
      return axis === 0 ? arch(p1, z, sz, y, sy) : arch(p1, x, sx, y, sy);
    default:
      if (axis === 0) return axial(type, p1, p2, y, z, x, sy, sz, sx);
      if (axis === 1) return axial(type, p1, p2, x, z, y, sx, sz, sy);
      return axial(type, p1, p2, x, y, z, sx, sy, sz);
  }
}

export function generateShape({ type = "BOX", sizeX, sizeY, sizeZ, axis = 1, thickness = 1, param1 = 0, param2 = 0, outline = "", fill = "" }, emit) {
  const t = (type || "BOX").toUpperCase();
  let sx = Math.max(1, Math.min(256, Math.trunc(sizeX)));
  let sy = Math.max(1, Math.min(256, Math.trunc(sizeY)));
  let sz = Math.max(1, Math.min(256, Math.trunc(sizeZ)));
  const ax = Math.max(0, Math.min(2, Math.trunc(axis)));
  if (t === "PLANE") {
    if (ax === 0) sx = 1;
    else if (ax === 1) sy = 1;
    else sz = 1;
  }
  const thick = Math.max(1, Math.min(256, Math.trunc(thickness || 1)));
  const p1 = Math.max(0, Math.trunc(param1 || 0));
  const p2 = Math.max(0, Math.trunc(param2 || 0));
  const outBlock = outline && String(outline).trim() ? String(outline).trim() : "";
  const fillBlock = fill && String(fill).trim() ? String(fill).trim() : "";
  if (!outBlock && !fillBlock) return;

  // Fast path for solid BOX where fill == outline or thickness covers entire box
  if (t === "BOX" && outBlock && (fillBlock === outBlock || thick * 2 >= Math.min(sx, sy, sz))) {
    for (let y = 0; y < sy; y++) {
      for (let z = 0; z < sz; z++) {
        for (let x = 0; x < sx; x++) {
          emit(x, y, z, outBlock);
        }
      }
    }
    return;
  }

  const total = sx * sy * sz;
  const dist = new Int16Array(total);
  const isFrame = t === "FRAME";
  let i = 0;
  for (let y = 0; y < sy; y++) {
    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++, i++) {
        dist[i] = inside(t, sx, sy, sz, ax, thick, p1, p2, x, y, z) ? FAR : 0;
      }
    }
  }

  if (!isFrame) {
    const strideY = sx * sz;
    for (let y = 0; y < sy; y++) {
      for (let z = 0; z < sz; z++) {
        let idx = y * strideY + z * sx;
        for (let x = 0; x < sx; x++, idx++) {
          let m = dist[idx];
          if (m === 0) continue;
          const lx = x === 0 ? 1 : dist[idx - 1] + 1;
          const lz = z === 0 ? 1 : dist[idx - sx] + 1;
          const ly = y === 0 ? 1 : dist[idx - strideY] + 1;
          if (lx < m) m = lx;
          if (lz < m) m = lz;
          if (ly < m) m = ly;
          dist[idx] = m;
        }
      }
    }
    for (let y = sy - 1; y >= 0; y--) {
      for (let z = sz - 1; z >= 0; z--) {
        let idx = y * strideY + z * sx + sx - 1;
        for (let x = sx - 1; x >= 0; x--, idx--) {
          let m = dist[idx];
          if (m === 0) continue;
          const rx = x === sx - 1 ? 1 : dist[idx + 1] + 1;
          const rz = z === sz - 1 ? 1 : dist[idx + sx] + 1;
          const ry = y === sy - 1 ? 1 : dist[idx + strideY] + 1;
          if (rx < m) m = rx;
          if (rz < m) m = rz;
          if (ry < m) m = ry;
          dist[idx] = m;
        }
      }
    }
  }

  i = 0;
  for (let y = 0; y < sy; y++) {
    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++, i++) {
        const d = dist[i];
        if (d === 0) continue;
        const blk = isFrame || d <= thick ? outBlock : fillBlock;
        if (blk) emit(x, y, z, blk);
      }
    }
  }
}
