// Pure-JS face-culled Minecraft voxel mesher with per-vertex Ambient Occlusion,
// accurate orientation for every block type, and zero Three.js dependencies (runs inside Web Worker!).

import { shortId, stateProperties, isAir } from "../engine/block_utils.js";
import { blockColorRgb, classifyBlock } from "./block_palette.js";
import { TILE, tileQuadUVs, rotFromPlusU } from "./component_tiles.js";

// SRGB [0..255] -> linear [0..1] for accurate Three.js vertexColors lighting
const SRGB_TO_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_TO_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

// Growable typed geometry buffer for one render bucket
class MeshBuilder {
  constructor(initialVerts = 2048) {
    this.pos = new Float32Array(initialVerts * 3);
    this.norm = new Float32Array(initialVerts * 3);
    this.uv = new Float32Array(initialVerts * 2);
    this.col = new Float32Array(initialVerts * 3);
    this.idx = new Uint32Array(initialVerts * 3);
    this.vCount = 0;
    this.iCount = 0;
  }

  ensure(addV, addI) {
    if (this.vCount + addV > this.pos.length / 3) {
      const cap = Math.max(this.vCount + addV, (this.pos.length / 3) * 2);
      const grow = (arr, mult) => { const n = new Float32Array(cap * mult); n.set(arr); return n; };
      this.pos = grow(this.pos, 3);
      this.norm = grow(this.norm, 3);
      this.uv = grow(this.uv, 2);
      this.col = grow(this.col, 3);
    }
    if (this.iCount + addI > this.idx.length) {
      const cap = Math.max(this.iCount + addI, this.idx.length * 2);
      const ni = new Uint32Array(cap);
      ni.set(this.idx);
      this.idx = ni;
    }
  }

  // Push one CCW outward quad with per-vertex linear RGB brightness multipliers
  quad(p0, p1, p2, p3, nx, ny, nz, lr, lg, lb, s0 = 1, s1 = 1, s2 = 1, s3 = 1, flipDiag = false, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    this.ensure(4, 6);
    const vo = this.vCount;
    const p = this.pos, n = this.norm, uv = this.uv, c = this.col;
    const vp = vo * 3, vu = vo * 2;

    p[vp] = p0[0]; p[vp + 1] = p0[1]; p[vp + 2] = p0[2];
    p[vp + 3] = p1[0]; p[vp + 4] = p1[1]; p[vp + 5] = p1[2];
    p[vp + 6] = p2[0]; p[vp + 7] = p2[1]; p[vp + 8] = p2[2];
    p[vp + 9] = p3[0]; p[vp + 10] = p3[1]; p[vp + 11] = p3[2];

    for (let k = 0; k < 4; k++) {
      const o = vp + k * 3;
      n[o] = nx; n[o + 1] = ny; n[o + 2] = nz;
    }

    uv[vu] = u0; uv[vu + 1] = v0;
    uv[vu + 2] = u1; uv[vu + 3] = v0;
    uv[vu + 4] = u1; uv[vu + 5] = v1;
    uv[vu + 6] = u0; uv[vu + 7] = v1;

    c[vp] = lr * s0; c[vp + 1] = lg * s0; c[vp + 2] = lb * s0;
    c[vp + 3] = lr * s1; c[vp + 4] = lg * s1; c[vp + 5] = lb * s1;
    c[vp + 6] = lr * s2; c[vp + 7] = lg * s2; c[vp + 8] = lb * s2;
    c[vp + 9] = lr * s3; c[vp + 10] = lg * s3; c[vp + 11] = lb * s3;

    const io = this.iCount, idx = this.idx;
    if (!flipDiag) {
      idx[io] = vo; idx[io + 1] = vo + 1; idx[io + 2] = vo + 2;
      idx[io + 3] = vo; idx[io + 4] = vo + 2; idx[io + 5] = vo + 3;
    } else {
      idx[io] = vo + 1; idx[io + 1] = vo + 2; idx[io + 2] = vo + 3;
      idx[io + 3] = vo + 1; idx[io + 4] = vo + 3; idx[io + 5] = vo;
    }
    this.vCount += 4;
    this.iCount += 6;
  }

  // Push one CCW quad with explicit per-vertex [u,v] pairs (for rotated atlas tiles!)
  quadUV(p0, p1, p2, p3, nx, ny, nz, lr, lg, lb, uvs, s0 = 1, s1 = 1, s2 = 1, s3 = 1, flipDiag = false) {
    this.ensure(4, 6);
    const vo = this.vCount;
    const p = this.pos, n = this.norm, uv = this.uv, c = this.col;
    const vp = vo * 3, vu = vo * 2;
    p[vp] = p0[0]; p[vp + 1] = p0[1]; p[vp + 2] = p0[2];
    p[vp + 3] = p1[0]; p[vp + 4] = p1[1]; p[vp + 5] = p1[2];
    p[vp + 6] = p2[0]; p[vp + 7] = p2[1]; p[vp + 8] = p2[2];
    p[vp + 9] = p3[0]; p[vp + 10] = p3[1]; p[vp + 11] = p3[2];
    for (let k = 0; k < 4; k++) { const o = vp + k * 3; n[o] = nx; n[o + 1] = ny; n[o + 2] = nz; }
    uv[vu] = uvs[0][0]; uv[vu + 1] = uvs[0][1];
    uv[vu + 2] = uvs[1][0]; uv[vu + 3] = uvs[1][1];
    uv[vu + 4] = uvs[2][0]; uv[vu + 5] = uvs[2][1];
    uv[vu + 6] = uvs[3][0]; uv[vu + 7] = uvs[3][1];
    c[vp] = lr * s0; c[vp + 1] = lg * s0; c[vp + 2] = lb * s0;
    c[vp + 3] = lr * s1; c[vp + 4] = lg * s1; c[vp + 5] = lb * s1;
    c[vp + 6] = lr * s2; c[vp + 7] = lg * s2; c[vp + 8] = lb * s2;
    c[vp + 9] = lr * s3; c[vp + 10] = lg * s3; c[vp + 11] = lb * s3;
    const io = this.iCount, idx = this.idx;
    if (!flipDiag) {
      idx[io] = vo; idx[io + 1] = vo + 1; idx[io + 2] = vo + 2;
      idx[io + 3] = vo; idx[io + 4] = vo + 2; idx[io + 5] = vo + 3;
    } else {
      idx[io] = vo + 1; idx[io + 1] = vo + 2; idx[io + 2] = vo + 3;
      idx[io + 3] = vo + 1; idx[io + 4] = vo + 3; idx[io + 5] = vo;
    }
    this.vCount += 4;
    this.iCount += 6;
  }

  // Axis-aligned box mapped to a single atlas tile across all 6 faces
  tileBox(x0, y0, z0, x1, y1, z1, tileIdx, lr = 1, lg = 1, lb = 1, faces = 63, topTile = tileIdx) {
    const uvs = tileQuadUVs(tileIdx, 0);
    const tUvs = topTile === tileIdx ? uvs : tileQuadUVs(topTile, 0);
    if (faces & 1) this.quadUV([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0], 0,1,0, lr,lg,lb, tUvs, 1,1,1,1);
    if (faces & 2) this.quadUV([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1], 0,-1,0, lr,lg,lb, uvs, 0.58,0.58,0.58,0.58);
    if (faces & 4) this.quadUV([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1], 1,0,0, lr,lg,lb, uvs, 0.88,0.88,0.88,0.88);
    if (faces & 8) this.quadUV([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0], -1,0,0, lr,lg,lb, uvs, 0.88,0.88,0.88,0.88);
    if (faces & 16) this.quadUV([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1], 0,0,1, lr,lg,lb, uvs, 0.78,0.78,0.78,0.78);
    if (faces & 32) this.quadUV([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0], 0,0,-1, lr,lg,lb, uvs, 0.78,0.78,0.78,0.78);
  }

  // Axis-aligned box [x0..x1, y0..y1, z0..z1] with guaranteed CCW outward winding
  box(x0, y0, z0, x1, y1, z1, lr, lg, lb, shade = true, faces = 63) {
    const t = shade ? 1.0 : 1.0;
    const bt = shade ? 0.58 : 1.0;
    const ns = shade ? 0.78 : 1.0;
    const ew = shade ? 0.88 : 1.0;
    // +Y (top)
    if (faces & 1) this.quad([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0], 0,1,0, lr,lg,lb, t,t,t,t);
    // -Y (bottom)
    if (faces & 2) this.quad([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1], 0,-1,0, lr,lg,lb, bt,bt,bt,bt);
    // +X (east)
    if (faces & 4) this.quad([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1], 1,0,0, lr,lg,lb, ew,ew,ew,ew);
    // -X (west)
    if (faces & 8) this.quad([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0], -1,0,0, lr,lg,lb, ew,ew,ew,ew);
    // +Z (south)
    if (faces & 16) this.quad([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1], 0,0,1, lr,lg,lb, ns,ns,ns,ns);
    // -Z (north)
    if (faces & 32) this.quad([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0], 0,0,-1, lr,lg,lb, ns,ns,ns,ns);
  }

  // Rotated vertical box centered at (cx, cy, cz) around Y axis
  rotBoxY(cx, y0, cz, halfW, halfD, y1, angleRad, lr, lg, lb) {
    const cs = Math.cos(angleRad), sn = Math.sin(angleRad);
    const pt = (lx, y, lz) => [cx + lx * cs - lz * sn, y, cz + lx * sn + lz * cs];
    const p00 = pt(-halfW, y0, -halfD), p10 = pt(halfW, y0, -halfD), p11 = pt(halfW, y0, halfD), p01 = pt(-halfW, y0, halfD);
    const q00 = pt(-halfW, y1, -halfD), q10 = pt(halfW, y1, -halfD), q11 = pt(halfW, y1, halfD), q01 = pt(-halfW, y1, halfD);
    this.quad(q01, q11, q10, q00, 0, 1, 0, lr, lg, lb, 1, 1, 1, 1);
    this.quad(p00, p10, p11, p01, 0, -1, 0, lr, lg, lb, 0.58, 0.58, 0.58, 0.58);
    this.quad(p01, p11, q11, q01, -sn, 0, cs, lr, lg, lb, 0.82, 0.82, 0.82, 0.82);
    this.quad(p10, p00, q00, q10, sn, 0, -cs, lr, lg, lb, 0.82, 0.82, 0.82, 0.82);
    this.quad(p11, p10, q10, q11, cs, 0, sn, lr, lg, lb, 0.88, 0.88, 0.88, 0.88);
    this.quad(p00, p01, q01, q00, -cs, 0, -sn, lr, lg, lb, 0.88, 0.88, 0.88, 0.88);
  }

  finish() {
    if (this.vCount === 0) return null;
    return {
      pos: this.pos.slice(0, this.vCount * 3),
      norm: this.norm.slice(0, this.vCount * 3),
      uv: this.uv.slice(0, this.vCount * 2),
      col: this.col.slice(0, this.vCount * 3),
      idx: this.idx.slice(0, this.iCount),
    };
  }
}

// 6 full-cube faces with CCW vertices and tangent axes for AO neighbor lookup
// [dx, dy, dz, shade, p0, p1, p2, p3, uAxis, vAxis]
const CUBE_FACES = [
  { d: [0, 1, 0], sh: 1.00, p: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]], cOff: [[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]], u: [1,0,0], v: [0,0,1], su: [-1,1,1,-1], sv: [1,1,-1,-1] },
  { d: [0,-1, 0], sh: 0.56, p: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]], u: [1,0,0], v: [0,0,1], su: [-1,1,1,-1], sv: [-1,-1,1,1] },
  { d: [1, 0, 0], sh: 0.86, p: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]], u: [0,0,1], v: [0,1,0], su: [1,-1,-1,1], sv: [-1,-1,1,1] },
  { d: [-1,0, 0], sh: 0.86, p: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]], u: [0,0,1], v: [0,1,0], su: [-1,1,1,-1], sv: [-1,-1,1,1] },
  { d: [0, 0, 1], sh: 0.76, p: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]], u: [1,0,0], v: [0,1,0], su: [-1,1,1,-1], sv: [-1,-1,1,1] },
  { d: [0, 0,-1], sh: 0.76, p: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]], u: [1,0,0], v: [0,1,0], su: [1,-1,-1,1], sv: [-1,-1,1,1] },
];

// Minecraft-style smooth corner Ambient Occlusion weights
const AO_LEVEL = [0.54, 0.72, 0.86, 1.0];

function aoValue(s1, s2, corner) {
  if (s1 && s2) return AO_LEVEL[0];
  return AO_LEVEL[3 - (s1 + s2 + corner)];
}

export function linRgb(rgb) {
  return [SRGB_TO_LIN[rgb[0] & 255], SRGB_TO_LIN[rgb[1] & 255], SRGB_TO_LIN[rgb[2] & 255]];
}

// Pack signed relative coordinates inside a fast dense Uint16Array grid (when bounds fit!)
// or fall back to a Map for extreme sparse worlds.
function buildGridLookup(xs, ys, zs, stateIds, minX, minY, minZ, maxX, maxY, maxZ) {
  const sx = maxX - minX + 1;
  const sy = maxY - minY + 1;
  const sz = maxZ - minZ + 1;
  const vol = sx * sy * sz;
  if (vol <= 8_000_000) {
    const grid = new Uint16Array(vol);
    const syz = sx * sz;
    for (let i = 0; i < xs.length; i++) {
      const y = ys[i];
      if (y < minY || y > maxY) continue;
      grid[(y - minY) * syz + (zs[i] - minZ) * sx + (xs[i] - minX)] = stateIds[i];
    }
    return {
      get(x, y, z) {
        const lx = x - minX, ly = y - minY, lz = z - minZ;
        if (lx < 0 || ly < 0 || lz < 0 || lx >= sx || ly >= sy || lz >= sz) return 0;
        return grid[ly * syz + lz * sx + lx];
      },
    };
  }
  const map = new Map();
  const key = (x, y, z) => ((x + 65536) * 17179869184 + (y + 65536) * 131072 + (z + 65536));
  for (let i = 0; i < xs.length; i++) {
    const y = ys[i];
    if (y < minY || y > maxY) continue;
    map.set(key(xs[i], y, zs[i]), stateIds[i]);
  }
  return {
    get(x, y, z) { return map.get(key(x, y, z)) || 0; },
  };
}

// Emit exact wall-attached panel opposite MC `facing` (e.g. facing=east -> west wall x=0)
function wallBox(b, facing, thick, y0, y1, w0, w1, lr, lg, lb) {
  if (facing === "east") b.box(0, y0, w0, thick, y1, w1, lr, lg, lb);
  else if (facing === "west") b.box(1 - thick, y0, w0, 1, y1, w1, lr, lg, lb);
  else if (facing === "south") b.box(w0, y0, 0, w1, y1, thick, lr, lg, lb);
  else b.box(w0, y0, 1 - thick, w1, y1, 1, lr, lg, lb); // north
}

function addOffsetBox(b, x, y, z, x0, y0, z0, x1, y1, z1, lr, lg, lb, faces = 63) {
  b.box(x + x0, y + y0, z + z0, x + x1, y + y1, z + z1, lr, lg, lb, true, faces);
}

const FACE_NAME = ["up", "down", "east", "west", "south", "north"];
const FACE_U_DIR = [[1,0,0], [1,0,0], [0,0,-1], [0,0,1], [1,0,0], [-1,0,0]];
const FACE_V_DIR = [[0,0,-1], [0,0,1], [0,1,0], [0,1,0], [0,1,0], [0,1,0]];
const DIR_VEC = {
  up: [0,1,0], down: [0,-1,0], east: [1,0,0], west: [-1,0,0], south: [0,0,1], north: [0,0,-1],
};
const OPP_DIR = { up: "down", down: "up", east: "west", west: "east", south: "north", north: "south" };
// Maps diode `facing` (input side) -> top-face UV rotation so tile +V points toward output (opposite facing)
const DIODE_OUT_ROT = { south: 0, west: 1, north: 2, east: 3 };

function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

// Map local (lx, lz) inside a horizontal diode oriented by MC `facing` (input=+Z in local, output=-Z in local)
function diodePt(x, y, z, facing, lx, ly, lz) {
  const dx = lx - 0.5, dz = lz - 0.5;
  if (facing === "north") return [x + 0.5 - dx, y + ly, z + 0.5 - dz];
  if (facing === "east")  return [x + 0.5 + dz, y + ly, z + 0.5 - dx];
  if (facing === "west")  return [x + 0.5 - dz, y + ly, z + 0.5 + dx];
  return [x + 0.5 + dx, y + ly, z + 0.5 + dz]; // south: local +Z = south (input), local -Z = north (output)
}

function diodeBox(b, x, y, z, facing, lx0, ly0, lz0, lx1, ly1, lz1, lr, lg, lb) {
  const a = diodePt(x, y, z, facing, lx0, ly0, lz0);
  const c = diodePt(x, y, z, facing, lx1, ly1, lz1);
  b.box(Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.min(a[2], c[2]),
        Math.max(a[0], c[0]), Math.max(a[1], c[1]), Math.max(a[2], c[2]), lr, lg, lb);
}

// Build complete mesh payload from flat typed voxel arrays (zero Three.js!)
export function buildVoxelMesh(xs, ys, zs, stateIds, palette, sliceMinY, sliceMaxY) {
  const count = xs.length;
  if (count === 0) return { solid: null, components: null, emissive: null, translucent: null, leaves: null, cutout: null, rendered: 0, culled: 0 };

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = xs[i], y = ys[i], z = zs[i];
    if (y < sliceMinY || y > sliceMaxY) continue;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  if (minX === Infinity) return { solid: null, components: null, emissive: null, translucent: null, leaves: null, cutout: null, rendered: 0, culled: 0 };

  // Pre-classify palette
  const FULL_COMPONENT_KINDS = new Set([
    "observer", "dispenser", "dropper", "redstone_block", "note_block",
    "target", "barrel", "redstone_lamp", "crafter", "copper_bulb", "shulker_box",
  ]);
  const info = palette.map((st, id) => {
    if (id === 0 || isAir(st)) return null;
    const cls = classifyBlock(st);
    const rgb = blockColorRgb(st);
    const [lr, lg, lb] = linRgb(rgb);
    const props = st.includes("[") ? stateProperties(st) : {};
    const isRetractedPiston = (cls.kind === "piston" || cls.kind === "sticky_piston") && props.extended !== "true";
    const opaque = ((cls.kind === "cube" || cls.kind === "machine") && !cls.emissive)
      || FULL_COMPONENT_KINDS.has(cls.kind) || isRetractedPiston;
    const short = shortId(st);
    return { ...cls, short, props, lr, lg, lb, opaque, connectsFence: opaque || cls.kind === "fence" || cls.kind === "wall" || cls.kind === "bars" };
  });

  // Lookup filtered by slice Y range so slicing reveals clean culled interiors!
  const rawGrid = buildGridLookup(xs, ys, zs, stateIds, minX, minY, minZ, maxX, maxY, maxZ);
  const at = (x, y, z) => {
    if (y < sliceMinY || y > sliceMaxY) return 0;
    return rawGrid.get(x, y, z);
  };
  const isOpaque = (x, y, z) => {
    const s = at(x, y, z);
    return s > 0 && Boolean(info[s]?.opaque);
  };
  const isConnect = (x, y, z, wantKind) => {
    const s = at(x, y, z);
    if (!s) return false;
    const inf = info[s];
    return Boolean(inf && (inf.opaque || inf.kind === wantKind));
  };

  const solid = new MeshBuilder(Math.min(200_000, Math.max(1024, count * 2)));
  const components = new MeshBuilder(Math.max(512, count * 4));
  const emissive = new MeshBuilder(1024);
  const translucent = new MeshBuilder(Math.max(512, Math.floor(count * 0.5)));
  const leaves = new MeshBuilder(1024);
  const cutout = new MeshBuilder(1024);

  // Emit a textured opaque cube into `components` with AO + face shading + per-face atlas tile & UV rotation
  const emitTileCube = (x, y, z, cr, cg, cb, faceFn) => {
    let anyFace = false;
    for (let f = 0; f < 6; f++) {
      const cf = CUBE_FACES[f];
      const nx = x + cf.d[0], ny = y + cf.d[1], nz = z + cf.d[2];
      if (isOpaque(nx, ny, nz)) continue;
      anyFace = true;
      const [ux, uy, uz] = cf.u, [vx, vy, vz] = cf.v;
      const ao = new Array(4);
      for (let k = 0; k < 4; k++) {
        const su = cf.su[k], sv = cf.sv[k];
        const b1 = isOpaque(nx + ux * su, ny + uy * su, nz + uz * su) ? 1 : 0;
        const b2 = isOpaque(nx + vx * sv, ny + vy * sv, nz + vz * sv) ? 1 : 0;
        const bc = (b1 && b2) ? 1 : (isOpaque(nx + ux * su + vx * sv, ny + uy * su + vy * sv, nz + uz * su + vz * sv) ? 1 : 0);
        ao[k] = aoValue(b1, b2, bc) * cf.sh;
      }
      const { tile, rot } = faceFn(f, FACE_NAME[f]);
      const uvs = tileQuadUVs(tile, rot || 0);
      const p = cf.p;
      components.quadUV(
        [x + p[0][0], y + p[0][1], z + p[0][2]],
        [x + p[1][0], y + p[1][1], z + p[1][2]],
        [x + p[2][0], y + p[2][1], z + p[2][2]],
        [x + p[3][0], y + p[3][1], z + p[3][2]],
        cf.d[0], cf.d[1], cf.d[2],
        cr, cg, cb, uvs, ao[0], ao[1], ao[2], ao[3],
        (ao[0] + ao[2]) < (ao[1] + ao[3]),
      );
    }
    return anyFace;
  };

  let rendered = 0, culled = 0;

  for (let i = 0; i < count; i++) {
    const y = ys[i];
    if (y < sliceMinY || y > sliceMaxY) continue;
    const sid = stateIds[i];
    const inf = info[sid];
    if (!inf) continue;
    const x = xs[i], z = zs[i];
    const { lr, lg, lb, props, kind, short } = inf;

    if (kind === "cube" || kind === "machine") {
      const target = inf.emissive ? emissive : solid;
      let anyFace = false;
      for (let f = 0; f < 6; f++) {
        const cf = CUBE_FACES[f];
        const nx = x + cf.d[0], ny = y + cf.d[1], nz = z + cf.d[2];
        if (isOpaque(nx, ny, nz)) continue;
        anyFace = true;
        // Per-vertex AO (4 corners)
        let s0 = 1, s1 = 1, s2 = 1, s3 = 1;
        if (!inf.emissive) {
          const [ux, uy, uz] = cf.u, [vx, vy, vz] = cf.v;
          const ao = new Array(4);
          for (let k = 0; k < 4; k++) {
            const su = cf.su[k], sv = cf.sv[k];
            const b1 = isOpaque(nx + ux * su, ny + uy * su, nz + uz * su) ? 1 : 0;
            const b2 = isOpaque(nx + vx * sv, ny + vy * sv, nz + vz * sv) ? 1 : 0;
            const bc = (b1 && b2) ? 1 : (isOpaque(nx + ux * su + vx * sv, ny + uy * su + vy * sv, nz + uz * su + vz * sv) ? 1 : 0);
            ao[k] = aoValue(b1, b2, bc) * cf.sh;
          }
          s0 = ao[0]; s1 = ao[1]; s2 = ao[2]; s3 = ao[3];
        } else {
          s0 = s1 = s2 = s3 = cf.sh * 0.92 + 0.08;
        }
        const p = cf.p;
        target.quad(
          [x + p[0][0], y + p[0][1], z + p[0][2]],
          [x + p[1][0], y + p[1][1], z + p[1][2]],
          [x + p[2][0], y + p[2][1], z + p[2][2]],
          [x + p[3][0], y + p[3][1], z + p[3][2]],
          cf.d[0], cf.d[1], cf.d[2],
          lr, lg, lb, s0, s1, s2, s3,
          (s0 + s2) < (s1 + s3),
        );
      }
      // Subtle dark front vent/screen accent on furnaces/smokers/blast furnaces
      if (kind === "machine" && anyFace) {
        const fc = props.facing || "north";
        const [flr, flg, flb] = [lr * 0.36, lg * 0.36, lb * 0.36];
        if (fc === "north" && !isOpaque(x, y, z - 1)) solid.quad([x+0.82,y+0.15,z-0.004],[x+0.18,y+0.15,z-0.004],[x+0.18,y+0.78,z-0.004],[x+0.82,y+0.78,z-0.004], 0,0,-1, flr,flg,flb);
        else if (fc === "south" && !isOpaque(x, y, z + 1)) solid.quad([x+0.18,y+0.15,z+1.004],[x+0.82,y+0.15,z+1.004],[x+0.82,y+0.78,z+1.004],[x+0.18,y+0.78,z+1.004], 0,0,1, flr,flg,flb);
        else if (fc === "east" && !isOpaque(x + 1, y, z)) solid.quad([x+1.004,y+0.15,z+0.82],[x+1.004,y+0.15,z+0.18],[x+1.004,y+0.78,z+0.18],[x+1.004,y+0.78,z+0.82], 1,0,0, flr,flg,flb);
        else if (fc === "west" && !isOpaque(x - 1, y, z)) solid.quad([x-0.004,y+0.15,z+0.18],[x-0.004,y+0.15,z+0.82],[x-0.004,y+0.78,z+0.82],[x-0.004,y+0.78,z+0.18], -1,0,0, flr,flg,flb);
      }
      if (anyFace) rendered++; else culled++;
      continue;
    }

    if (kind === "translucent") {
      let anyFace = false;
      for (let f = 0; f < 6; f++) {
        const cf = CUBE_FACES[f];
        const nb = at(x + cf.d[0], y + cf.d[1], z + cf.d[2]);
        if (nb === sid || (nb > 0 && info[nb]?.opaque)) continue;
        anyFace = true;
        const p = cf.p;
        translucent.quad(
          [x + p[0][0], y + p[0][1], z + p[0][2]],
          [x + p[1][0], y + p[1][1], z + p[1][2]],
          [x + p[2][0], y + p[2][1], z + p[2][2]],
          [x + p[3][0], y + p[3][1], z + p[3][2]],
          cf.d[0], cf.d[1], cf.d[2],
          lr, lg, lb, cf.sh, cf.sh, cf.sh, cf.sh,
        );
      }
      if (anyFace) rendered++; else culled++;
      continue;
    }

    if (kind === "leaves") {
      let anyFace = false;
      for (let f = 0; f < 6; f++) {
        const cf = CUBE_FACES[f];
        const nx = x + cf.d[0], ny = y + cf.d[1], nz = z + cf.d[2];
        if (isOpaque(nx, ny, nz)) continue;
        anyFace = true;
        const p = cf.p;
        leaves.quad(
          [x + p[0][0], y + p[0][1], z + p[0][2]],
          [x + p[1][0], y + p[1][1], z + p[1][2]],
          [x + p[2][0], y + p[2][1], z + p[2][2]],
          [x + p[3][0], y + p[3][1], z + p[3][2]],
          cf.d[0], cf.d[1], cf.d[2],
          lr, lg, lb, cf.sh, cf.sh, cf.sh, cf.sh,
        );
      }
      if (anyFace) rendered++; else culled++;
      continue;
    }

    rendered++;

    if (kind === "observer") {
      const fc = props.facing || "north";
      const bk = OPP_DIR[fc] || "south";
      const bv = DIR_VEC[bk] || [0,0,1];
      const on = props.powered === "true";
      const shown = emitTileCube(x, y, z, 1, 1, 1, (f, fn) => {
        if (fn === fc) return { tile: TILE.OBS_FACE, rot: 0 };
        if (fn === bk) return { tile: on ? TILE.OBS_BACK_ON : TILE.OBS_BACK_OFF, rot: 0 };
        return { tile: TILE.OBS_SIDE, rot: rotFromPlusU(dot3(bv, FACE_U_DIR[f]), dot3(bv, FACE_V_DIR[f])) };
      });
      if (!shown) { rendered--; culled++; }
      continue;
    } else if (kind === "dispenser" || kind === "dropper") {
      const fc = props.facing || "north";
      const frontTile = kind === "dispenser" ? TILE.DISPENSER_FRONT : TILE.DROPPER_FRONT;
      const shown = emitTileCube(x, y, z, 1, 1, 1, (f, fn) => {
        if (fn === fc) return { tile: frontTile, rot: 0 };
        if (fn === "up" || fn === "down") return { tile: TILE.MACHINE_TOP, rot: 0 };
        return { tile: TILE.MACHINE_SIDE, rot: 0 };
      });
      if (!shown) { rendered--; culled++; }
      continue;
    } else if (kind === "piston" || kind === "sticky_piston") {
      const fc = props.facing || "north";
      const bk = OPP_DIR[fc] || "south";
      const fv = DIR_VEC[fc] || [0,0,-1];
      const sticky = kind === "sticky_piston";
      const headTile = sticky ? TILE.PISTON_HEAD_STICKY : TILE.PISTON_HEAD;
      if (props.extended !== "true") {
        const shown = emitTileCube(x, y, z, 1, 1, 1, (f, fn) => {
          if (fn === fc) return { tile: headTile, rot: 0 };
          if (fn === bk) return { tile: TILE.PISTON_BACK, rot: 0 };
          return { tile: TILE.PISTON_SIDE, rot: rotFromPlusU(dot3(fv, FACE_U_DIR[f]), dot3(fv, FACE_V_DIR[f])) };
        });
        if (!shown) { rendered--; culled++; }
      } else {
        // Extended piston body (recessed 4/16 on facing side)
        const bx0 = fc === "west" ? 0.25 : 0, bx1 = fc === "east" ? 0.75 : 1;
        const by0 = fc === "down" ? 0.25 : 0, by1 = fc === "up" ? 0.75 : 1;
        const bz0 = fc === "north" ? 0.25 : 0, bz1 = fc === "south" ? 0.75 : 1;
        components.tileBox(x + bx0, y + by0, z + bz0, x + bx1, y + by1, z + bz1, TILE.PISTON_BACK);
        // Short exposed shaft + head slab
        const hx0 = x + fv[0] * 0.75, hy0 = y + fv[1] * 0.75, hz0 = z + fv[2] * 0.75;
        components.tileBox(hx0 + 0.375, hy0 + 0.375, hz0 + 0.375, hx0 + 0.625, hy0 + 0.625, hz0 + 0.625, TILE.PISTON_HEAD);
      }
      continue;
    } else if (kind === "redstone_block") {
      const shown = emitTileCube(x, y, z, 1, 1, 1, () => ({ tile: TILE.REDSTONE_BLOCK, rot: 0 }));
      if (!shown) { rendered--; culled++; }
      continue;
    } else if (kind === "note_block") {
      const shown = emitTileCube(x, y, z, 1, 1, 1, () => ({ tile: TILE.NOTE_BLOCK, rot: 0 }));
      if (!shown) { rendered--; culled++; }
      continue;
    } else if (kind === "target") {
      const shown = emitTileCube(x, y, z, 1, 1, 1, () => ({ tile: TILE.TARGET, rot: 0 }));
      if (!shown) { rendered--; culled++; }
      continue;
    } else if (kind === "barrel") {
      const fc = props.facing || "up";
      const bk = OPP_DIR[fc] || "down";
      const shown = emitTileCube(x, y, z, 1, 1, 1, (f, fn) => ({
        tile: (fn === fc || fn === bk) ? TILE.BARREL_TOP : TILE.BARREL_SIDE, rot: 0,
      }));
      if (!shown) { rendered--; culled++; }
      continue;
    } else if (kind === "redstone_lamp") {
      const lit = props.lit === "true";
      const shown = emitTileCube(x, y, z, 1, 1, 1, () => ({ tile: lit ? TILE.LAMP_ON : TILE.LAMP_OFF, rot: 0 }));
      if (!shown) { rendered--; culled++; }
      continue;
    } else if (kind === "crafter") {
      const fc = (props.orientation || "north_up").split("_")[0];
      const shown = emitTileCube(x, y, z, 1, 1, 1, (f, fn) => {
        if (fn === fc) return { tile: TILE.CRAFTER_FRONT, rot: 0 };
        if (fn === "up") return { tile: TILE.CRAFTER_TOP, rot: 0 };
        return { tile: TILE.MACHINE_SIDE, rot: 0 };
      });
      if (!shown) { rendered--; culled++; }
      continue;
    } else if (kind === "copper_bulb") {
      const lit = props.lit === "true";
      const tint = short.includes("oxidized") ? [0.42, 0.72, 0.56] : short.includes("weathered") ? [0.55, 0.76, 0.52] : [1, 1, 1];
      const shown = emitTileCube(x, y, z, tint[0], tint[1], tint[2], () => ({ tile: lit ? TILE.COPPER_BULB_ON : TILE.COPPER_BULB_OFF, rot: 0 }));
      if (!shown) { rendered--; culled++; }
      continue;
    } else if (kind === "shulker_box") {
      const shown = emitTileCube(x, y, z, lr, lg, lb, (f, fn) => ({
        tile: (fn === "up" || fn === "down") ? TILE.SHULKER_TOP : TILE.SHULKER_SIDE, rot: 0,
      }));
      if (!shown) { rendered--; culled++; }
      continue;
    } else if (kind === "hopper") {
      const fc = props.facing || "down";
      const o = TILE.HOPPER_OUTSIDE;
      const ins = TILE.HOPPER_INSIDE;
      // 4 outer rim walls forming a real hollow top basin (y = 0.625..1.0)
      components.tileBox(x + 0, y + 0.625, z + 0, x + 1, y + 1, z + 0.125, o);
      components.tileBox(x + 0, y + 0.625, z + 0.875, x + 1, y + 1, z + 1, o);
      components.tileBox(x + 0, y + 0.625, z + 0.125, x + 0.125, y + 1, z + 0.875, o);
      components.tileBox(x + 0.875, y + 0.625, z + 0.125, x + 1, y + 1, z + 0.875, o);
      // Dark floor inside basin
      components.tileBox(x + 0.125, y + 0.625, z + 0.125, x + 0.875, y + 0.70, z + 0.875, ins);
      // Tapered lower bowl
      components.tileBox(x + 0.25, y + 0.25, z + 0.25, x + 0.75, y + 0.625, z + 0.75, o);
      // Directional output spout pointing straight into `props.facing`!
      if (fc === "down") components.tileBox(x + 0.375, y + 0, z + 0.375, x + 0.625, y + 0.25, z + 0.625, o);
      else if (fc === "north") components.tileBox(x + 0.375, y + 0.25, z + 0, x + 0.625, y + 0.5, z + 0.25, o);
      else if (fc === "south") components.tileBox(x + 0.375, y + 0.25, z + 0.75, x + 0.625, y + 0.5, z + 1, o);
      else if (fc === "west") components.tileBox(x + 0, y + 0.25, z + 0.375, x + 0.25, y + 0.5, z + 0.625, o);
      else if (fc === "east") components.tileBox(x + 0.75, y + 0.25, z + 0.375, x + 1, y + 0.5, z + 0.625, o);
    } else if (kind === "comparator") {
      const fc = props.facing || "north";
      const sub = props.mode === "subtract";
      const on = props.powered === "true";
      const plateTile = sub ? TILE.COMP_TOP_SUB : TILE.COMP_TOP;
      const topUvs = tileQuadUVs(plateTile, DIODE_OUT_ROT[fc] ?? 0);
      const sideUvs = tileQuadUVs(TILE.MACHINE_TOP, 0);
      // Flat 2/16 base plate with directional arrow triangle pointing to output (opposite facing)
      components.tileBox(x, y, z, x + 1, y + 0.125, z + 1, TILE.MACHINE_TOP, 1, 1, 1, 62);
      components.quadUV([x, y + 0.125, z + 1], [x + 1, y + 0.125, z + 1], [x + 1, y + 0.125, z], [x, y + 0.125, z], 0, 1, 0, 1, 1, 1, topUvs);
      // 2 rear input torches (local z=0.80) + 1 front output/subtract torch (local z=0.18)
      const [rr, rg, rb] = on ? [0.92, 0.015, 0.008] : [0.24, 0.02, 0.015];
      const [fr, fg, fb] = sub ? [0.98, 0.02, 0.008] : (on ? [0.80, 0.012, 0.006] : [0.22, 0.02, 0.015]);
      const drawTorch = (lx, lz, h, tr, tg, tb) => {
        diodeBox(solid, x, y, z, fc, lx - 0.055, 0.125, lz - 0.055, lx + 0.055, h - 0.09, lz + 0.055, 0.28, 0.16, 0.07);
        const target = (tr > 0.5) ? emissive : solid;
        diodeBox(target, x, y, z, fc, lx - 0.068, h - 0.09, lz - 0.068, lx + 0.068, h + 0.03, lz + 0.068, tr, tg, tb);
      };
      drawTorch(0.28, 0.78, 0.36, rr, rg, rb);
      drawTorch(0.72, 0.78, 0.36, rr, rg, rb);
      drawTorch(0.50, 0.18, sub ? 0.36 : 0.28, fr, fg, fb);
      void sideUvs;
    } else if (kind === "repeater") {
      const fc = props.facing || "north";
      const on = props.powered === "true";
      const delay = Math.max(1, Math.min(4, Number(props.delay) || 1));
      const topUvs = tileQuadUVs(TILE.REP_TOP, DIODE_OUT_ROT[fc] ?? 0);
      components.tileBox(x, y, z, x + 1, y + 0.125, z + 1, TILE.MACHINE_TOP, 1, 1, 1, 62);
      components.quadUV([x, y + 0.125, z + 1], [x + 1, y + 0.125, z + 1], [x + 1, y + 0.125, z], [x, y + 0.125, z], 0, 1, 0, 1, 1, 1, topUvs);
      const [tr, tg, tb] = on ? [0.96, 0.018, 0.008] : [0.24, 0.02, 0.015];
      const target = on ? emissive : solid;
      // Front fixed torch (local z=0.18), rear sliding torch based on delay 1..4
      const rz = 0.36 + (delay - 1) * 0.16;
      diodeBox(solid, x, y, z, fc, 0.445, 0.125, 0.125, 0.555, 0.34, 0.235, 0.28, 0.16, 0.07);
      diodeBox(target, x, y, z, fc, 0.432, 0.34, 0.112, 0.568, 0.46, 0.248, tr, tg, tb);
      diodeBox(solid, x, y, z, fc, 0.445, 0.125, rz - 0.055, 0.555, 0.34, rz + 0.055, 0.28, 0.16, 0.07);
      diodeBox(target, x, y, z, fc, 0.432, 0.34, rz - 0.068, 0.568, 0.46, rz + 0.068, tr, tg, tb);
    } else if (kind === "redstone_wire") {
      const pwr = Math.max(0, Math.min(15, Number(props.power) || 0));
      const t = pwr / 15;
      // Linear crimson values tuned for ACESFilmic tone mapping (keeps dust ruby-red, not orange!)
      const wr = 0.08 + 0.84 * (t * t);
      const wg = 0.002 + 0.010 * t * t;
      const wb = 0.002 + 0.004 * t;
      const target = pwr > 0 ? emissive : solid;
      const cn = props.north === "side" || props.north === "up";
      const cs = props.south === "side" || props.south === "up";
      const ce = props.east === "side" || props.east === "up";
      const cw = props.west === "side" || props.west === "up";
      const anySide = cn || cs || ce || cw;
      // Center dust pad
      addOffsetBox(target, x, y, z, 0.34, 0, 0.34, 0.66, 0.05, 0.66, wr, wg, wb);
      if (cn || !anySide) addOffsetBox(target, x, y, z, 0.38, 0, 0, 0.62, 0.045, 0.38, wr, wg, wb);
      if (cs || !anySide) addOffsetBox(target, x, y, z, 0.38, 0, 0.62, 0.62, 0.045, 1, wr, wg, wb);
      if (ce || !anySide) addOffsetBox(target, x, y, z, 0.62, 0, 0.38, 1, 0.045, 0.62, wr, wg, wb);
      if (cw || !anySide) addOffsetBox(target, x, y, z, 0, 0, 0.38, 0.38, 0.045, 0.62, wr, wg, wb);
      // Upward climbing strips
      if (props.north === "up") addOffsetBox(target, x, y, z, 0.38, 0, 0.0, 0.62, 1, 0.045, wr, wg, wb);
      if (props.south === "up") addOffsetBox(target, x, y, z, 0.38, 0, 0.955, 0.62, 1, 1, wr, wg, wb);
      if (props.east === "up")  addOffsetBox(target, x, y, z, 0.955, 0, 0.38, 1, 1, 0.62, wr, wg, wb);
      if (props.west === "up")  addOffsetBox(target, x, y, z, 0.0, 0, 0.38, 0.045, 1, 0.62, wr, wg, wb);
    } else if (kind === "redstone_torch") {
      const lit = props.lit !== "false";
      const [fr, fg, fb] = lit ? [0.96, 0.015, 0.008] : [0.24, 0.02, 0.015];
      const tgt = lit ? emissive : solid;
      if (!short.includes("wall")) {
        addOffsetBox(solid, x, y, z, 0.4375, 0, 0.4375, 0.5625, 0.50, 0.5625, 0.28, 0.16, 0.07);
        addOffsetBox(tgt, x, y, z, 0.42, 0.50, 0.42, 0.58, 0.66, 0.58, fr, fg, fb);
      } else {
        const fc = props.facing || "north";
        const cx = fc === "east" ? 0.22 : fc === "west" ? 0.78 : 0.5;
        const cz = fc === "south" ? 0.22 : fc === "north" ? 0.78 : 0.5;
        addOffsetBox(solid, x, y, z, cx - 0.0625, 0.22, cz - 0.0625, cx + 0.0625, 0.70, cz + 0.0625, 0.28, 0.16, 0.07);
        addOffsetBox(tgt, x, y, z, cx - 0.08, 0.70, cz - 0.08, cx + 0.08, 0.86, cz + 0.08, fr, fg, fb);
      }
    } else if (kind === "lever") {
      const on = props.powered === "true";
      addOffsetBox(solid, x, y, z, 0.30, 0, 0.30, 0.70, 0.18, 0.70, 0.22, 0.22, 0.24);
      addOffsetBox(solid, x, y, z, 0.44, 0.18, on ? 0.56 : 0.32, 0.56, 0.62, on ? 0.68 : 0.44, 0.28, 0.16, 0.07);
    } else if (kind === "stairs") {
      const f = props.facing || "north";
      const top = props.half === "top";
      const sy0 = top ? 0.5 : 0, sy1 = top ? 1 : 0.5;
      const by0 = top ? 0 : 0.5, by1 = top ? 0.5 : 1;

      // Exterior face culling mask against adjacent opaque blocks
      let slabMask = 63;
      if (isOpaque(x, y + 1, z) && top) slabMask &= ~1;
      if (isOpaque(x, y - 1, z) && !top) slabMask &= ~2;
      if (isOpaque(x + 1, y, z)) slabMask &= ~4;
      if (isOpaque(x - 1, y, z)) slabMask &= ~8;
      if (isOpaque(x, y, z + 1)) slabMask &= ~16;
      if (isOpaque(x, y, z - 1)) slabMask &= ~32;

      // Resolve stair corner shape (explicit property if present, else auto-detect from neighbors like MC)
      const LEFT = { north: "west", west: "south", south: "east", east: "north" };
      const RIGHT = { north: "east", east: "south", south: "west", west: "north" };
      const OPP = { north: "south", south: "north", east: "west", west: "east" };
      const DVEC = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
      const stairAt = (dx, dz) => {
        const s = at(x + dx, y, z + dz);
        if (!s) return null;
        const ninf = info[s];
        if (!ninf || ninf.kind !== "stairs") return null;
        return { facing: ninf.props.facing || "north", top: ninf.props.half === "top" };
      };
      const isDiffStair = (dx, dz) => {
        const st = stairAt(dx, dz);
        return !st || st.top !== top || st.facing !== f;
      };

      let shape = props.shape || "";
      if (!shape) {
        const [fdx, fdz] = DVEC[f] || [0, -1];
        const back = stairAt(fdx, fdz);
        if (back && back.top === top && back.facing !== f && back.facing !== OPP[f]) {
          const [sdx, sdz] = DVEC[OPP[back.facing]];
          if (isDiffStair(sdx, sdz)) shape = back.facing === LEFT[f] ? "outer_left" : "outer_right";
        }
        if (!shape) {
          const [odx, odz] = DVEC[OPP[f]] || [0, 1];
          const front = stairAt(odx, odz);
          if (front && front.top === top && front.facing !== f && front.facing !== OPP[f]) {
            const [sdx, sdz] = DVEC[front.facing];
            if (isDiffStair(sdx, sdz)) shape = front.facing === LEFT[f] ? "inner_left" : "inner_right";
          }
        }
        if (!shape) shape = "straight";
      }

      // Compute filled quadrants on the step half: [nw, ne, sw, se]
      let nw = false, ne = false, sw = false, se = false;
      const setQuad = (dirA, dirB) => {
        if ((dirA === "north" || dirB === "north") && (dirA === "west" || dirB === "west")) nw = true;
        if ((dirA === "north" || dirB === "north") && (dirA === "east" || dirB === "east")) ne = true;
        if ((dirA === "south" || dirB === "south") && (dirA === "west" || dirB === "west")) sw = true;
        if ((dirA === "south" || dirB === "south") && (dirA === "east" || dirB === "east")) se = true;
      };
      if (shape === "outer_left") {
        setQuad(f, LEFT[f]);
      } else if (shape === "outer_right") {
        setQuad(f, RIGHT[f]);
      } else if (shape === "inner_left") {
        nw = ne = sw = se = true;
        const oa = OPP[f], ob = RIGHT[f];
        if ((oa === "north" || ob === "north") && (oa === "west" || ob === "west")) nw = false;
        if ((oa === "north" || ob === "north") && (oa === "east" || ob === "east")) ne = false;
        if ((oa === "south" || ob === "south") && (oa === "west" || ob === "west")) sw = false;
        if ((oa === "south" || ob === "south") && (oa === "east" || ob === "east")) se = false;
      } else if (shape === "inner_right") {
        nw = ne = sw = se = true;
        const oa = OPP[f], ob = LEFT[f];
        if ((oa === "north" || ob === "north") && (oa === "west" || ob === "west")) nw = false;
        if ((oa === "north" || ob === "north") && (oa === "east" || ob === "east")) ne = false;
        if ((oa === "south" || ob === "south") && (oa === "west" || ob === "west")) sw = false;
        if ((oa === "south" || ob === "south") && (oa === "east" || ob === "east")) se = false;
      } else {
        if (f === "north") { nw = true; ne = true; }
        else if (f === "south") { sw = true; se = true; }
        else if (f === "east") { ne = true; se = true; }
        else { nw = true; sw = true; }
      }

      // Full slab half
      addOffsetBox(solid, x, y, z, 0, sy0, 0, 1, sy1, 1, lr, lg, lb, slabMask);

      // Step half: emit merged boxes with internal quadrant faces & touching slab face culled
      const stepOuterY = top ? (isOpaque(x, y - 1, z) ? 0 : 2) : (isOpaque(x, y + 1, z) ? 0 : 1);
      const qMask = (e, w, s, n) => {
        let m = stepOuterY;
        if (e) m |= 4;
        if (w) m |= 8;
        if (s) m |= 16;
        if (n) m |= 32;
        return m;
      };
      const extE = !isOpaque(x + 1, y, z);
      const extW = !isOpaque(x - 1, y, z);
      const extS = !isOpaque(x, y, z + 1);
      const extN = !isOpaque(x, y, z - 1);

      if (nw && ne && !sw && !se) {
        addOffsetBox(solid, x, y, z, 0, by0, 0, 1, by1, 0.5, lr, lg, lb, qMask(extE, extW, true, extN));
      } else if (sw && se && !nw && !ne) {
        addOffsetBox(solid, x, y, z, 0, by0, 0.5, 1, by1, 1, lr, lg, lb, qMask(extE, extW, extS, true));
      } else if (ne && se && !nw && !sw) {
        addOffsetBox(solid, x, y, z, 0.5, by0, 0, 1, by1, 1, lr, lg, lb, qMask(extE, true, extS, extN));
      } else if (nw && sw && !ne && !se) {
        addOffsetBox(solid, x, y, z, 0, by0, 0, 0.5, by1, 1, lr, lg, lb, qMask(true, extW, extS, extN));
      } else {
        if (nw) addOffsetBox(solid, x, y, z, 0, by0, 0, 0.5, by1, 0.5, lr, lg, lb, qMask(!ne, extW, !sw, extN));
        if (ne) addOffsetBox(solid, x, y, z, 0.5, by0, 0, 1, by1, 0.5, lr, lg, lb, qMask(extE, !nw, !se, extN));
        if (sw) addOffsetBox(solid, x, y, z, 0, by0, 0.5, 0.5, by1, 1, lr, lg, lb, qMask(!se, extW, extS, !nw));
        if (se) addOffsetBox(solid, x, y, z, 0.5, by0, 0.5, 1, by1, 1, lr, lg, lb, qMask(extE, !sw, extS, !ne));
      }
    } else if (kind === "slab") {
      if (props.type === "double") addOffsetBox(solid, x, y, z, 0, 0, 0, 1, 1, 1, lr, lg, lb);
      else if (props.type === "top") addOffsetBox(solid, x, y, z, 0, 0.5, 0, 1, 1, 1, lr, lg, lb);
      else addOffsetBox(solid, x, y, z, 0, 0, 0, 1, 0.5, 1, lr, lg, lb);
    } else if (kind === "trapdoor") {
      if (props.open === "true") {
        const fc = props.facing || "north";
        const b = { box: (x0,y0,z0,x1,y1,z1,r,g,bl) => addOffsetBox(solid, x, y, z, x0,y0,z0,x1,y1,z1,r,g,bl) };
        wallBox(b, fc, 0.1875, 0, 1, 0, 1, lr, lg, lb);
      } else {
        const top = props.half === "top";
        addOffsetBox(solid, x, y, z, 0, top ? 0.8125 : 0, 0, 1, top ? 1 : 0.1875, 1, lr, lg, lb);
      }
    } else if (kind === "door") {
      const fc = props.facing || "north";
      const b = { box: (x0,y0,z0,x1,y1,z1,r,g,bl) => addOffsetBox(solid, x, y, z, x0,y0,z0,x1,y1,z1,r,g,bl) };
      wallBox(b, fc, 0.1875, 0, 1, 0, 1, lr, lg, lb);
    } else if (kind === "wall_sign") {
      const fc = props.facing || "north";
      const b = { box: (x0,y0,z0,x1,y1,z1,r,g,bl) => addOffsetBox(solid, x, y, z, x0,y0,z0,x1,y1,z1,r,g,bl) };
      wallBox(b, fc, 0.085, 0.28, 0.78, 0.04, 0.96, lr, lg, lb);
    } else if (kind === "sign") {
      // Standing sign post + plaque rotated by MC `rotation` (0..15, 0 = south +Z)
      const rot = ((Number(props.rotation) || 0) * Math.PI * 2) / 16;
      addOffsetBox(solid, x, y, z, 0.455, 0, 0.455, 0.545, 0.56, 0.545, lr * 0.75, lg * 0.75, lb * 0.75);
      solid.rotBoxY(x + 0.5, y + 0.52, z + 0.5, 0.46, 0.045, y + 1.0, -rot, lr, lg, lb);
    } else if (kind === "ladder") {
      const fc = props.facing || "north";
      const b = { box: (x0,y0,z0,x1,y1,z1,r,g,bl) => addOffsetBox(solid, x, y, z, x0,y0,z0,x1,y1,z1,r,g,bl) };
      wallBox(b, fc, 0.08, 0, 1, 0.08, 0.92, lr, lg, lb);
    } else if (kind === "vine") {
      const hasAny = props.north === "true" || props.south === "true" || props.east === "true" || props.west === "true" || props.up === "true";
      const inset = 0.05;
      if (props.north === "true" || !hasAny) cutout.quad([x+1,y,z+inset],[x,y,z+inset],[x,y+1,z+inset],[x+1,y+1,z+inset], 0,0,1, lr,lg,lb, 0.9,0.9,0.9,0.9);
      if (props.south === "true") cutout.quad([x,y,z+1-inset],[x+1,y,z+1-inset],[x+1,y+1,z+1-inset],[x,y+1,z+1-inset], 0,0,-1, lr,lg,lb, 0.9,0.9,0.9,0.9);
      if (props.east === "true") cutout.quad([x+1-inset,y,z+1],[x+1-inset,y,z],[x+1-inset,y+1,z],[x+1-inset,y+1,z+1], -1,0,0, lr,lg,lb, 0.9,0.9,0.9,0.9);
      if (props.west === "true") cutout.quad([x+inset,y,z],[x+inset,y,z+1],[x+inset,y+1,z+1],[x+inset,y+1,z], 1,0,0, lr,lg,lb, 0.9,0.9,0.9,0.9);
      if (props.up === "true") cutout.quad([x,y+1-inset,z+1],[x+1,y+1-inset,z+1],[x+1,y+1-inset,z],[x,y+1-inset,z], 0,-1,0, lr,lg,lb, 0.9,0.9,0.9,0.9);
    } else if (kind === "hanging" || kind === "cross") {
      // Crossed diagonal X-sheets (thin, airy, double-sided cutout!)
      const lo = kind === "hanging" ? 0.14 : 0.12;
      const hi = kind === "hanging" ? 0.86 : 0.88;
      const yTop = (short === "pale_hanging_moss" || short.startsWith("cave_vines")) ? y + 1.0 : y + 0.88;
      const yBot = (short === "pale_hanging_moss" && props.tip === "true") ? y + 0.22 : y;
      cutout.quad([x+lo,yBot,z+lo],[x+hi,yBot,z+hi],[x+hi,yTop,z+hi],[x+lo,yTop,z+lo], 0.7,0.2,-0.7, lr,lg,lb, 0.95,0.95,0.95,0.95);
      cutout.quad([x+lo,yBot,z+hi],[x+hi,yBot,z+lo],[x+hi,yTop,z+lo],[x+lo,yTop,z+hi], 0.7,0.2,0.7, lr,lg,lb, 0.95,0.95,0.95,0.95);
      if (short.startsWith("cave_vines") && props.berries === "true") {
        // Warm glowing glow-berry dots!
        addOffsetBox(emissive, x, y, z, 0.36, 0.30, 0.36, 0.64, 0.56, 0.64, 1.0, 0.68, 0.18);
      }
    } else if (kind === "rail") {
      const ew = props.shape === "east_west";
      if (ew) {
        for (let s = 0; s < 4; s++) {
          const sx = 0.08 + s * 0.25;
          addOffsetBox(solid, x, y, z, sx, 0.0, 0.12, sx + 0.10, 0.045, 0.88, 0.22, 0.13, 0.06);
        }
        addOffsetBox(solid, x, y, z, 0, 0.03, 0.18, 1, 0.08, 0.28, 0.62, 0.62, 0.64);
        addOffsetBox(solid, x, y, z, 0, 0.03, 0.72, 1, 0.08, 0.82, 0.62, 0.62, 0.64);
      } else {
        for (let s = 0; s < 4; s++) {
          const sz = 0.08 + s * 0.25;
          addOffsetBox(solid, x, y, z, 0.12, 0.0, sz, 0.88, 0.045, sz + 0.10, 0.22, 0.13, 0.06);
        }
        addOffsetBox(solid, x, y, z, 0.18, 0.03, 0, 0.28, 0.08, 1, 0.62, 0.62, 0.64);
        addOffsetBox(solid, x, y, z, 0.72, 0.03, 0, 0.82, 0.08, 1, 0.62, 0.62, 0.64);
      }
    } else if (kind === "carpet") {
      addOffsetBox(solid, x, y, z, 0, 0, 0, 1, 0.0625, 1, lr, lg, lb);
    } else if (kind === "fence") {
      addOffsetBox(solid, x, y, z, 0.375, 0, 0.375, 0.625, 1, 0.625, lr, lg, lb);
      const r = (x0,y0,z0,x1,y1,z1) => addOffsetBox(solid, x, y, z, x0,y0,z0,x1,y1,z1, lr, lg, lb);
      if (isConnect(x + 1, y, z, "fence")) { r(0.625, 0.375, 0.4375, 1, 0.5625, 0.5625); r(0.625, 0.75, 0.4375, 1, 0.9375, 0.5625); }
      if (isConnect(x - 1, y, z, "fence")) { r(0, 0.375, 0.4375, 0.375, 0.5625, 0.5625); r(0, 0.75, 0.4375, 0.375, 0.9375, 0.5625); }
      if (isConnect(x, y, z + 1, "fence")) { r(0.4375, 0.375, 0.625, 0.5625, 0.5625, 1); r(0.4375, 0.75, 0.625, 0.5625, 0.9375, 1); }
      if (isConnect(x, y, z - 1, "fence")) { r(0.4375, 0.375, 0, 0.5625, 0.5625, 0.375); r(0.4375, 0.75, 0, 0.5625, 0.9375, 0.375); }
    } else if (kind === "wall") {
      const wallConn = (dx, dz) => {
        const s = at(x + dx, y, z + dz);
        if (!s) return false;
        const ninf = info[s];
        return Boolean(ninf && (ninf.opaque || ninf.kind === "wall" || ninf.kind === "bars"));
      };
      const aboveId = at(x, y + 1, z);
      const aboveInf = aboveId ? info[aboveId] : null;
      const aboveSolid = Boolean(aboveInf && aboveInf.opaque);
      const aboveWall = Boolean(aboveInf && aboveInf.kind === "wall");
      const belowId = at(x, y - 1, z);
      const belowInf = belowId ? info[belowId] : null;
      const belowSolid = Boolean(belowInf && belowInf.opaque);

      const armHeight = (dir, dx, dz) => {
        const explicit = props[dir];
        if (explicit === "tall") return 1.0;
        if (explicit === "low") return 0.875;
        if (explicit === "none") return 0;
        if (!wallConn(dx, dz)) return 0;
        if (aboveSolid) return 1.0;
        if (aboveWall) {
          const ap = aboveInf.props[dir];
          if (ap === "low" || ap === "tall") return 1.0;
          const s = at(x + dx, y + 1, z + dz);
          const ninf = s ? info[s] : null;
          if (ninf && (ninf.opaque || ninf.kind === "wall" || ninf.kind === "bars")) return 1.0;
        }
        return 0.875;
      };

      const hE = armHeight("east", 1, 0);
      const hW = armHeight("west", -1, 0);
      const hS = armHeight("south", 0, 1);
      const hN = armHeight("north", 0, -1);

      const straightEW = hE > 0 && hW > 0 && hN === 0 && hS === 0;
      const straightNS = hN > 0 && hS > 0 && hE === 0 && hW === 0;
      const hasPost = props.up != null ? (props.up === "true") : !(straightEW || straightNS);

      const cTop = aboveSolid || aboveWall;
      const cBot = belowSolid || Boolean(belowInf && belowInf.kind === "wall");
      const cE = isOpaque(x + 1, y, z) || (at(x + 1, y, z) > 0 && info[at(x + 1, y, z)]?.kind === "wall");
      const cW = isOpaque(x - 1, y, z) || (at(x - 1, y, z) > 0 && info[at(x - 1, y, z)]?.kind === "wall");
      const cS = isOpaque(x, y, z + 1) || (at(x, y, z + 1) > 0 && info[at(x, y, z + 1)]?.kind === "wall");
      const cN = isOpaque(x, y, z - 1) || (at(x, y, z - 1) > 0 && info[at(x, y, z - 1)]?.kind === "wall");

      if (!hasPost && straightEW) {
        if (hE === hW) {
          let m = 16 | 32;
          if (!(hE >= 1 && cTop)) m |= 1;
          if (!cBot) m |= 2;
          if (!cE) m |= 4;
          if (!cW) m |= 8;
          addOffsetBox(solid, x, y, z, 0, 0, 0.3125, 1, hE, 0.6875, lr, lg, lb, m);
        } else {
          addOffsetBox(solid, x, y, z, 0, 0, 0.3125, 0.5, hW, 0.6875, lr, lg, lb, 63 & ~(cBot ? 2 : 0) & ~(cW ? 8 : 0));
          addOffsetBox(solid, x, y, z, 0.5, 0, 0.3125, 1, hE, 0.6875, lr, lg, lb, 63 & ~(cBot ? 2 : 0) & ~(cE ? 4 : 0));
        }
      } else if (!hasPost && straightNS) {
        if (hN === hS) {
          let m = 4 | 8;
          if (!(hN >= 1 && cTop)) m |= 1;
          if (!cBot) m |= 2;
          if (!cS) m |= 16;
          if (!cN) m |= 32;
          addOffsetBox(solid, x, y, z, 0.3125, 0, 0, 0.6875, hN, 1, lr, lg, lb, m);
        } else {
          addOffsetBox(solid, x, y, z, 0.3125, 0, 0, 0.6875, hN, 0.5, lr, lg, lb, 63 & ~(cBot ? 2 : 0) & ~(cN ? 32 : 0));
          addOffsetBox(solid, x, y, z, 0.3125, 0, 0.5, 0.6875, hS, 1, lr, lg, lb, 63 & ~(cBot ? 2 : 0) & ~(cS ? 16 : 0));
        }
      } else {
        if (hasPost) {
          let pm = 63;
          if (cTop) pm &= ~1;
          if (cBot) pm &= ~2;
          addOffsetBox(solid, x, y, z, 0.25, 0, 0.25, 0.75, 1, 0.75, lr, lg, lb, pm);
        }
        const xMin = hasPost ? 0.25 : 0.3125;
        const xMax = hasPost ? 0.75 : 0.6875;
        const zMin = hasPost ? 0.25 : 0.3125;
        const zMax = hasPost ? 0.75 : 0.6875;
        if (hE > 0) {
          let m = 16 | 32;
          if (!(hE >= 1 && cTop)) m |= 1;
          if (!cBot) m |= 2;
          if (!cE) m |= 4;
          if (!hasPost) m |= 8;
          addOffsetBox(solid, x, y, z, xMax, 0, 0.3125, 1, hE, 0.6875, lr, lg, lb, m);
        }
        if (hW > 0) {
          let m = 16 | 32;
          if (!(hW >= 1 && cTop)) m |= 1;
          if (!cBot) m |= 2;
          if (!cW) m |= 8;
          if (!hasPost) m |= 4;
          addOffsetBox(solid, x, y, z, 0, 0, 0.3125, xMin, hW, 0.6875, lr, lg, lb, m);
        }
        if (hS > 0) {
          let m = 4 | 8;
          if (!(hS >= 1 && cTop)) m |= 1;
          if (!cBot) m |= 2;
          if (!cS) m |= 16;
          if (!hasPost) m |= 32;
          addOffsetBox(solid, x, y, z, 0.3125, 0, zMax, 0.6875, hS, 1, lr, lg, lb, m);
        }
        if (hN > 0) {
          let m = 4 | 8;
          if (!(hN >= 1 && cTop)) m |= 1;
          if (!cBot) m |= 2;
          if (!cN) m |= 32;
          if (!hasPost) m |= 16;
          addOffsetBox(solid, x, y, z, 0.3125, 0, 0, 0.6875, hN, zMin, lr, lg, lb, m);
        }
      }
    } else if (kind === "bars") {
      addOffsetBox(solid, x, y, z, 0.4375, 0, 0.4375, 0.5625, 1, 0.5625, lr, lg, lb);
      if (isConnect(x + 1, y, z, "bars")) addOffsetBox(solid, x, y, z, 0.5625, 0, 0.4375, 1, 1, 0.5625, lr, lg, lb);
      if (isConnect(x - 1, y, z, "bars")) addOffsetBox(solid, x, y, z, 0, 0, 0.4375, 0.4375, 1, 0.5625, lr, lg, lb);
      if (isConnect(x, y, z + 1, "bars")) addOffsetBox(solid, x, y, z, 0.4375, 0, 0.5625, 0.5625, 1, 1, lr, lg, lb);
      if (isConnect(x, y, z - 1, "bars")) addOffsetBox(solid, x, y, z, 0.4375, 0, 0, 0.5625, 1, 0.4375, lr, lg, lb);
    } else if (kind === "chain") {
      const ax = props.axis || "y";
      if (ax === "x") addOffsetBox(solid, x, y, z, 0, 0.42, 0.42, 1, 0.58, 0.58, lr, lg, lb);
      else if (ax === "z") addOffsetBox(solid, x, y, z, 0.42, 0.42, 0, 0.58, 0.58, 1, lr, lg, lb);
      else addOffsetBox(solid, x, y, z, 0.42, 0, 0.42, 0.58, 1, 0.58, lr, lg, lb);
    } else if (kind === "lantern") {
      const hang = props.hanging === "true";
      const y0 = hang ? 0.12 : 0;
      const ir = 0.09, ig = 0.10, ib = 0.13;
      addOffsetBox(solid, x, y, z, 0.31, y0, 0.31, 0.69, y0 + 0.06, 0.69, ir, ig, ib);
      addOffsetBox(emissive, x, y, z, 0.33, y0 + 0.06, 0.33, 0.67, y0 + 0.44, 0.67, lr, lg, lb);
      addOffsetBox(solid, x, y, z, 0.31, y0 + 0.44, 0.31, 0.69, y0 + 0.50, 0.69, ir, ig, ib);
      addOffsetBox(solid, x, y, z, 0.375, y0 + 0.50, 0.375, 0.625, y0 + 0.58, 0.625, ir, ig, ib);
      if (hang) addOffsetBox(solid, x, y, z, 0.45, y0 + 0.58, 0.45, 0.55, 1.0, 0.55, ir, ig, ib);
    } else if (kind === "torch") {
      const isWall = short.includes("wall_torch");
      const [fr, fg, fb] = short.includes("soul") ? [0.22, 0.85, 0.96] : [1.0, 0.78, 0.18];
      if (!isWall) {
        addOffsetBox(solid, x, y, z, 0.4375, 0, 0.4375, 0.5625, 0.50, 0.5625, 0.28, 0.16, 0.07);
        addOffsetBox(emissive, x, y, z, 0.42, 0.50, 0.42, 0.58, 0.66, 0.58, fr, fg, fb);
      } else {
        const fc = props.facing || "north";
        const cx = fc === "east" ? 0.22 : fc === "west" ? 0.78 : 0.5;
        const cz = fc === "south" ? 0.22 : fc === "north" ? 0.78 : 0.5;
        addOffsetBox(solid, x, y, z, cx - 0.0625, 0.22, cz - 0.0625, cx + 0.0625, 0.70, cz + 0.0625, 0.28, 0.16, 0.07);
        addOffsetBox(emissive, x, y, z, cx - 0.08, 0.70, cz - 0.08, cx + 0.08, 0.86, cz + 0.08, fr, fg, fb);
      }
    } else if (kind === "rod") {
      addOffsetBox(emissive, x, y, z, 0.4375, 0, 0.4375, 0.5625, 1, 0.5625, lr, lg, lb);
    } else if (kind === "mushroom") {
      addOffsetBox(solid, x, y, z, 0.4375, 0, 0.4375, 0.5625, 0.28, 0.5625, 0.62, 0.58, 0.50);
      addOffsetBox(solid, x, y, z, 0.28, 0.25, 0.28, 0.72, 0.46, 0.72, lr, lg, lb);
    } else if (kind === "brewing_stand") {
      addOffsetBox(solid, x, y, z, 0.125, 0, 0.125, 0.875, 0.125, 0.875, 0.22, 0.22, 0.23);
      addOffsetBox(solid, x, y, z, 0.4375, 0.125, 0.4375, 0.5625, 0.875, 0.5625, 0.76, 0.58, 0.16);
      addOffsetBox(solid, x, y, z, 0.18, 0.30, 0.45, 0.82, 0.38, 0.55, 0.58, 0.42, 0.14);
    } else if (kind === "bed") {
      const f = props.facing || "east";
      const isHead = props.part === "head";
      // Mattress + legs
      addOffsetBox(solid, x, y, z, 0, 0.1875, 0, 1, 0.5625, 1, lr, lg, lb);
      // White pillow end on head piece
      if (isHead) {
        if (f === "east") addOffsetBox(solid, x, y, z, 0.55, 0.5625, 0.08, 0.96, 0.60, 0.92, 0.86, 0.86, 0.88);
        else if (f === "west") addOffsetBox(solid, x, y, z, 0.04, 0.5625, 0.08, 0.45, 0.60, 0.92, 0.86, 0.86, 0.88);
        else if (f === "south") addOffsetBox(solid, x, y, z, 0.08, 0.5625, 0.55, 0.92, 0.60, 0.96, 0.86, 0.86, 0.88);
        else addOffsetBox(solid, x, y, z, 0.08, 0.5625, 0.04, 0.92, 0.60, 0.45, 0.86, 0.86, 0.88);
      }
      // Wooden corner legs
      const [wr, wg, wb] = [0.22, 0.13, 0.05];
      addOffsetBox(solid, x, y, z, 0, 0, 0, 0.1875, 0.1875, 0.1875, wr, wg, wb);
      addOffsetBox(solid, x, y, z, 0.8125, 0, 0, 1, 0.1875, 0.1875, wr, wg, wb);
      addOffsetBox(solid, x, y, z, 0, 0, 0.8125, 0.1875, 0.1875, 1, wr, wg, wb);
      addOffsetBox(solid, x, y, z, 0.8125, 0, 0.8125, 1, 0.1875, 1, wr, wg, wb);
    } else if (kind === "chest") {
      const f = props.facing || "north";
      const ty = props.type || "single";
      let x0 = 0.0625, x1 = 0.9375, z0 = 0.0625, z1 = 0.9375;
      // Exact MC 26.3 double-chest seam (verified in manhattan_bot_base_stilts.vgs:
      // facing=north: left at x=0 joins right at x=1; facing=south: right at x=0 joins left at x=1)
      if (ty === "left") {
        if (f === "north") x1 = 1;
        else if (f === "south") x0 = 0;
        else if (f === "east") z1 = 1;
        else z0 = 0;
      } else if (ty === "right") {
        if (f === "north") x0 = 0;
        else if (f === "south") x1 = 1;
        else if (f === "east") z0 = 0;
        else z1 = 1;
      }
      addOffsetBox(solid, x, y, z, x0, 0, z0, x1, 0.875, z1, lr, lg, lb);
      // Silver front latch centered on single chest or meeting at the double-chest seam
      let lx0 = 0.44, lx1 = 0.56, lz0 = 0.44, lz1 = 0.56;
      if (f === "north" || f === "south") {
        if (ty === "left") { lx0 = f === "north" ? 0.92 : 0.0; lx1 = f === "north" ? 1.0 : 0.08; }
        else if (ty === "right") { lx0 = f === "north" ? 0.0 : 0.92; lx1 = f === "north" ? 0.08 : 1.0; }
        lz0 = f === "north" ? 0.01 : 0.93; lz1 = f === "north" ? 0.07 : 0.99;
      } else {
        if (ty === "left") { lz0 = f === "east" ? 0.92 : 0.0; lz1 = f === "east" ? 1.0 : 0.08; }
        else if (ty === "right") { lz0 = f === "east" ? 0.0 : 0.92; lz1 = f === "east" ? 0.08 : 1.0; }
        lx0 = f === "east" ? 0.93 : 0.01; lx1 = f === "east" ? 0.99 : 0.07;
      }
      addOffsetBox(solid, x, y, z, lx0, 0.44, lz0, lx1, 0.62, lz1, 0.68, 0.68, 0.70);
    } else {
      addOffsetBox(solid, x, y, z, 0, 0, 0, 1, 1, 1, lr, lg, lb);
    }
  }

  return {
    solid: solid.finish(),
    components: components.finish(),
    emissive: emissive.finish(),
    translucent: translucent.finish(),
    leaves: leaves.finish(),
    cutout: cutout.finish(),
    rendered,
    culled,
  };
}
