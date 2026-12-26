// Bit-exact JS port of Vitruvius Noise.java and GraphEvaluator.chance() (BigInt 64-bit)

const C_X = BigInt.asIntN(64, 0x9E3779B97F4A7C15n);
const C_Y = BigInt.asIntN(64, 0xC2B2AE3D27D4EB4Fn);
const C_Z = BigInt.asIntN(64, 0x165667B19E3779F9n);
const C_S = BigInt.asIntN(64, 0xD6E8FEB86659FD93n);
const C_C = BigInt.asIntN(64, 0x27D4EB2F165667C5n);
const MASK64 = 0xFFFFFFFFFFFFFFFFn;
const MASK53 = 0x1FFFFFFFFFFFFFn;
const INV_53 = 1 / 9007199254740992; // 1 / 2^53

export function hashInt(x, y, z, seed) {
  let h = BigInt.asIntN(
    64,
    BigInt(x | 0) * C_X + BigInt(y | 0) * C_Y + BigInt(z | 0) * C_Z + BigInt(seed | 0) * C_S
  );
  let u = h & MASK64;
  u ^= u >> 32n;
  u = (u * (C_S & MASK64)) & MASK64;
  u ^= u >> 32n;
  u = (u * (C_S & MASK64)) & MASK64;
  u ^= u >> 32n;
  return Number(BigInt.asIntN(32, u));
}

export function unit(hash) {
  return (hash >>> 8) / 16777216.0;
}

// Matches Java SplittableRandom(seed).nextDouble() (SplitMix64 mix64 + >>> 11)
function splitMix64NextDouble(seedBig) {
  let z = (seedBig + 0x9E3779B97F4A7C15n) & MASK64;
  z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & MASK64;
  z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & MASK64;
  z = z ^ (z >> 31n);
  return Number((z >> 11n) & MASK53) * INV_53;
}

export function chance(seed, x, y, z) {
  const h = (
    BigInt(Math.trunc(seed)) * C_X +
    BigInt(x | 0) * C_Y +
    BigInt(y | 0) * C_Z +
    BigInt(z | 0) * C_C
  ) & MASK64;
  return splitMix64NextDouble(h);
}

export function randomFromSeed(seedNum) {
  const buf = new ArrayBuffer(8);
  const dv = new DataView(buf);
  dv.setFloat64(0, seedNum === 0 ? 0 : seedNum, false);
  const bits = dv.getBigUint64(0, false);
  return splitMix64NextDouble(bits);
}

function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
function lerp(t, a, b) { return a + t * (b - a); }
function grad(hash, x, y, z) {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}

export function perlin(x, y, z, seed) {
  const X = Math.floor(x);
  const Y = Math.floor(y);
  const Z = Math.floor(z);
  x -= X; y -= Y; z -= Z;
  const u = fade(x), v = fade(y), w = fade(z);
  return lerp(w,
    lerp(v,
      lerp(u, grad(hashInt(X, Y, Z, seed), x, y, z), grad(hashInt(X + 1, Y, Z, seed), x - 1, y, z)),
      lerp(u, grad(hashInt(X, Y + 1, Z, seed), x, y - 1, z), grad(hashInt(X + 1, Y + 1, Z, seed), x - 1, y - 1, z))),
    lerp(v,
      lerp(u, grad(hashInt(X, Y, Z + 1, seed), x, y, z - 1), grad(hashInt(X + 1, Y, Z + 1, seed), x - 1, y, z - 1)),
      lerp(u, grad(hashInt(X, Y + 1, Z + 1, seed), x, y - 1, z - 1), grad(hashInt(X + 1, Y + 1, Z + 1, seed), x - 1, y - 1, z - 1))));
}

export function valueNoise(x, y, z, seed) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const u = fade(x - X), v = fade(y - Y), w = fade(z - Z);
  return lerp(w,
    lerp(v,
      lerp(u, unit(hashInt(X, Y, Z, seed)), unit(hashInt(X + 1, Y, Z, seed))),
      lerp(u, unit(hashInt(X, Y + 1, Z, seed)), unit(hashInt(X + 1, Y + 1, Z, seed)))),
    lerp(v,
      lerp(u, unit(hashInt(X, Y, Z + 1, seed)), unit(hashInt(X + 1, Y, Z + 1, seed))),
      lerp(u, unit(hashInt(X, Y + 1, Z + 1, seed)), unit(hashInt(X + 1, Y + 1, Z + 1, seed)))));
}

const F3 = 1 / 3;
const G3 = 1 / 6;

function corner(h, x, y, z) {
  let t = 0.6 - x * x - y * y - z * z;
  if (t < 0) return 0;
  t *= t;
  return t * t * grad(h, x, y, z);
}

export function simplex(x, y, z, seed) {
  const s = (x + y + z) * F3;
  const i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s);
  const t = (i + j + k) * G3;
  const x0 = x - (i - t), y0 = y - (j - t), z0 = z - (k - t);
  let i1, j1, k1, i2, j2, k2;
  if (x0 >= y0) {
    if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
    else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
  } else {
    if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
    else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
    else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
  }
  const n = corner(hashInt(i, j, k, seed), x0, y0, z0)
    + corner(hashInt(i + i1, j + j1, k + k1, seed), x0 - i1 + G3, y0 - j1 + G3, z0 - k1 + G3)
    + corner(hashInt(i + i2, j + j2, k + k2, seed), x0 - i2 + 2 * G3, y0 - j2 + 2 * G3, z0 - k2 + 2 * G3)
    + corner(hashInt(i + 1, j + 1, k + 1, seed), x0 - 1 + 3 * G3, y0 - 1 + 3 * G3, z0 - 1 + 3 * G3);
  return Math.max(-1, Math.min(1, 32 * n));
}

export function voronoi(x, y, z, seed, flat = false, cells = false) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  let best = Infinity;
  let bestHash = 0;
  const yr = flat ? 0 : 1;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dy = -yr; dy <= yr; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = X + dx, cy = Y + dy, cz = Z + dz;
        const h = hashInt(cx, cy, cz, seed);
        const fx = cx + unit(h) - x;
        const fy = flat ? 0 : cy + unit(hashInt(cx, cy, cz, seed ^ 0x5bd1e995)) - y;
        const fz = cz + unit(hashInt(cx, cy, cz, seed + 0x68e31da4)) - z;
        const d = fx * fx + fy * fy + fz * fz;
        if (d < best) { best = d; bestHash = h; }
      }
    }
  }
  if (!cells) return Math.sqrt(best);
  const rot = (bestHash << 13) | (bestHash >>> 19);
  return unit(Math.imul(rot, 0x2545F491));
}

export function sampleNoise(kind, scale, octaves, roughness, seed, flat, ridged, x, y, z) {
  const sc = !Number.isFinite(scale) || scale < 0.25 ? 0.25 : scale;
  const inv = 1 / sc;
  const px = (x + 0.5) * inv;
  const py = ((flat ? 0 : y) + 0.5) * inv;
  const pz = (z + 0.5) * inv;
  const k = (kind || "PERLIN").toUpperCase();
  if (k === "WHITE") return unit(hashInt(Math.floor(px), flat ? 0 : Math.floor(py), Math.floor(pz), seed));
  if (k === "CELLS") return Math.max(0, Math.min(1, voronoi(px, py, pz, seed, flat, true)));
  const oct = Math.max(1, Math.min(8, octaves | 0));
  const rough = Math.max(0, Math.min(1, Number.isFinite(roughness) ? roughness : 0.5));
  let total = 0, norm = 0, amp = 1, freq = 1;
  for (let o = 0; o < oct; o++) {
    const s = (seed | 0) + o * 1013;
    const sx = px * freq + o * 19.19, sy = py * freq + o * 7.31, sz = pz * freq + o * 13.7;
    let n;
    if (k === "SIMPLEX") n = simplex(sx, sy, sz, s);
    else if (k === "VALUE") n = valueNoise(sx, sy, sz, s) * 2 - 1;
    else if (k === "VORONOI") n = Math.min(1, voronoi(sx, sy, sz, s, flat, false)) * 2 - 1;
    else n = Math.max(-1, Math.min(1, perlin(sx, sy, sz, s) * 1.35));
    if (ridged) n = 1 - 2 * Math.abs(n);
    total += amp * n;
    norm += amp;
    amp *= rough;
    freq *= 2;
    if (amp < 1e-4) break;
  }
  const v = norm === 0 ? 0 : total / norm;
  return Math.max(0, Math.min(1, 0.5 + 0.5 * v));
}

export function pyNoise(x, y, z, scale = 16, seed = 0, octaves = 1) {
  return sampleNoise("PERLIN", scale, octaves, 0.5, seed, false, false, x, y, z);
}

export function pyHash(x, y, z, seed = 0) {
  return unit(hashInt(Math.floor(x), Math.floor(y), Math.floor(z), Math.floor(seed)));
}
