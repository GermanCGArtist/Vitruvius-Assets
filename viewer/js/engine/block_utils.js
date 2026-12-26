// Block ID/state parsing, property merging, rotation, mirroring, and completion.

import { floorMod } from "./node_math.js";

export function blockId(state) {
  if (!state || typeof state !== "string") return null;
  let id = state.trim();
  const idx = id.indexOf("[");
  if (idx >= 0) id = id.slice(0, idx).trim();
  if (!id) return null;
  return id.includes(":") ? id : `minecraft:${id}`;
}

export function shortId(state) {
  const id = blockId(state);
  if (!id) return "air";
  return id.startsWith("minecraft:") ? id.slice(10) : id;
}

export function parseProperties(properties) {
  if (!properties || !String(properties).trim()) return {};
  let s = String(properties).trim();
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1).trim();
  if (!s) return {};
  const out = {};
  for (const raw of s.split(",")) {
    const part = raw.trim();
    if (!part) continue;
    const eq = part.indexOf("=");
    if (eq <= 0 || eq >= part.length - 1) continue;
    out[part.slice(0, eq).trim().toLowerCase()] = part.slice(eq + 1).trim().toLowerCase();
  }
  return out;
}

export function stateProperties(state) {
  if (!state || typeof state !== "string") return {};
  const idx = state.indexOf("[");
  if (idx < 0) return {};
  const end = state.lastIndexOf("]");
  if (end <= idx) return {};
  return parseProperties(state.slice(idx + 1, end));
}

export function formatState(id, props) {
  if (!id) return "minecraft:air";
  const keys = Object.keys(props || {}).sort();
  if (keys.length === 0) return id;
  return `${id}[${keys.map((k) => `${k}=${props[k]}`).join(",")}]`;
}

export function isAir(state) {
  const id = shortId(state);
  return !state || id === "air" || id === "cave_air" || id === "void_air";
}

// Which properties a Minecraft block supports when copying via Replace (keepProperties=true)
export function supportedProperties(id) {
  const s = shortId(id);
  if (s.endsWith("_stairs")) return new Set(["facing", "half", "shape", "waterlogged"]);
  if (s.endsWith("_slab")) return new Set(["type", "waterlogged"]);
  if (s.endsWith("_trapdoor")) return new Set(["facing", "half", "open", "powered", "waterlogged"]);
  if (s.endsWith("_door")) return new Set(["facing", "half", "hinge", "open", "powered"]);
  if (s.endsWith("_bed")) return new Set(["facing", "part", "occupied"]);
  if (s === "chest" || s === "trapped_chest") return new Set(["facing", "type", "waterlogged"]);
  if (s === "ender_chest" || s === "furnace" || s === "blast_furnace" || s === "smoker" || s === "dispenser" || s === "dropper" || s === "observer" || s === "piston" || s === "sticky_piston" || s === "barrel" || s === "hopper" || s === "lectern" || s === "loom" || s === "stonecutter" || s === "anvil" || s === "chipped_anvil" || s === "damaged_anvil" || s === "wall_torch" || s === "soul_wall_torch" || s === "redstone_wall_torch" || s.endsWith("_wall_sign") || s.endsWith("_wall_hanging_sign") || s.endsWith("_wall_banner") || s === "ladder") {
    return new Set(["facing", "lit", "open", "waterlogged", "type", "half"]);
  }
  if (s.endsWith("_log") || s.endsWith("_wood") || s.endsWith("_stem") || s.endsWith("_hyphae") || s === "basalt" || s === "polished_basalt" || s === "quartz_pillar" || s === "purpur_pillar" || s === "bone_block" || s === "hay_block" || s === "chain" || s === "deepslate") {
    return new Set(["axis", "waterlogged"]);
  }
  if (s.endsWith("_fence") || s.endsWith("_pane") || s === "iron_bars") return new Set(["north", "south", "east", "west", "waterlogged"]);
  if (s.endsWith("_wall")) return new Set(["north", "south", "east", "west", "up", "waterlogged"]);
  if (s.endsWith("_fence_gate")) return new Set(["facing", "in_wall", "open", "powered"]);
  if (s.endsWith("_leaves")) return new Set(["distance", "persistent", "waterlogged"]);
  if (s.endsWith("_sign")) return new Set(["rotation", "waterlogged"]);
  if (s === "lantern" || s === "soul_lantern") return new Set(["hanging", "waterlogged"]);
  return new Set();
}

export function withProperties(target, from) {
  const targetId = blockId(target);
  if (!targetId) return target;
  if (String(target).includes("[")) return formatState(targetId, stateProperties(target));
  const allowed = supportedProperties(targetId);
  if (allowed.size === 0) return targetId;
  const srcProps = stateProperties(from);
  const kept = {};
  for (const [k, v] of Object.entries(srcProps)) {
    if (allowed.has(k)) kept[k] = v;
  }
  return formatState(targetId, kept);
}

export function setProperties(state, targetBlock, properties, keepProperties = true) {
  const overrides = parseProperties(properties);
  const baseId = blockId(targetBlock) || blockId(state);
  if (!baseId) return state;
  const allowed = supportedProperties(baseId);
  const merged = {};
  if (keepProperties) {
    for (const [k, v] of Object.entries(stateProperties(state))) {
      if (allowed.size === 0 || allowed.has(k)) merged[k] = v;
    }
  }
  if (targetBlock && String(targetBlock).trim()) {
    Object.assign(merged, stateProperties(targetBlock));
  }
  Object.assign(merged, overrides);
  return formatState(baseId, merged);
}

// ------------------------------------------------------------------ Grid rotation (matches GridRotation.java)

export function normalizeRot(tx = 0, ty = 0, tz = 0) {
  return { x: floorMod(Math.trunc(tx), 4), y: floorMod(Math.trunc(ty), 4), z: floorMod(Math.trunc(tz), 4) };
}

export function isIdentityRot(rot) {
  return !rot || (rot.x === 0 && rot.y === 0 && rot.z === 0);
}

export function rotateVec(p, rot) {
  let x = p.x, y = p.y, z = p.z;
  for (let i = 0; i < rot.x; i++) { const ny = z, nz = -y; y = ny; z = nz; }
  for (let i = 0; i < rot.y; i++) { const nx = -z, nz = x; x = nx; z = nz; }
  for (let i = 0; i < rot.z; i++) { const nx = y, ny = -x; x = nx; y = ny; }
  return { x: x === 0 ? 0 : x, y: y === 0 ? 0 : y, z: z === 0 ? 0 : z };
}

const DIR_VEC = {
  east: { x: 1, y: 0, z: 0 },
  west: { x: -1, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  down: { x: 0, y: -1, z: 0 },
  south: { x: 0, y: 0, z: 1 },
  north: { x: 0, y: 0, z: -1 },
};

function vecToDir(v) {
  if (v.x === 1) return "east";
  if (v.x === -1) return "west";
  if (v.y === 1) return "up";
  if (v.y === -1) return "down";
  if (v.z === 1) return "south";
  if (v.z === -1) return "north";
  return null;
}

function rotateDir(dir, rot) {
  const v = DIR_VEC[dir];
  if (!v) return dir;
  return vecToDir(rotateVec(v, rot)) || dir;
}

export function rotateState(state, rot) {
  if (isIdentityRot(rot) || !state || !state.includes("[")) return state;
  const id = blockId(state);
  const props = stateProperties(state);
  const out = { ...props };

  const upDir = rotateDir("up", rot);
  if (props.facing) {
    out.facing = rotateDir(props.facing, rot);
  }
  if (props.axis) {
    const dv = props.axis === "x" ? DIR_VEC.east : props.axis === "y" ? DIR_VEC.up : DIR_VEC.south;
    const rv = rotateVec(dv, rot);
    out.axis = rv.x !== 0 ? "x" : rv.y !== 0 ? "y" : "z";
  }
  if (props.half && (props.half === "top" || props.half === "bottom") && upDir === "down") {
    out.half = props.half === "top" ? "bottom" : "top";
  }
  if (props.type && (props.type === "top" || props.type === "bottom") && upDir === "down") {
    out.type = props.type === "top" ? "bottom" : "top";
  }
  if (props.rotation && /^\d+$/.test(props.rotation) && upDir === "up") {
    out.rotation = String(floorMod(Number(props.rotation) + rot.y * 4, 16));
  }
  if (props.north !== undefined || props.south !== undefined || props.east !== undefined || props.west !== undefined) {
    for (const side of ["north", "south", "east", "west"]) {
      if (props[side] !== undefined) {
        const dest = rotateDir(side, rot);
        if (DIR_VEC[dest] && dest !== "up" && dest !== "down") out[dest] = props[side];
      }
    }
  }
  return formatState(id, out);
}

export function mirrorState(state, axis) {
  if (!state || !state.includes("[")) return state;
  const id = blockId(state);
  const props = stateProperties(state);
  const out = { ...props };
  if (axis === 0) {
    if (props.facing === "east") out.facing = "west";
    else if (props.facing === "west") out.facing = "east";
    if (props.hinge === "left") out.hinge = "right";
    else if (props.hinge === "right") out.hinge = "left";
    if (shortId(id).includes("chest") && (props.type === "left" || props.type === "right")) {
      out.type = props.type === "left" ? "right" : "left";
    }
    if (props.east !== undefined || props.west !== undefined) {
      out.east = props.west ?? props.east;
      out.west = props.east ?? props.west;
    }
    if (props.rotation && /^\d+$/.test(props.rotation)) {
      out.rotation = String(floorMod(16 - Number(props.rotation), 16));
    }
  } else if (axis === 1) {
    if (props.half === "top") out.half = "bottom";
    else if (props.half === "bottom") out.half = "top";
    if (props.type === "top") out.type = "bottom";
    else if (props.type === "bottom") out.type = "top";
    if (props.facing === "up") out.facing = "down";
    else if (props.facing === "down") out.facing = "up";
  } else if (axis === 2) {
    if (props.facing === "north") out.facing = "south";
    else if (props.facing === "south") out.facing = "north";
    if (props.hinge === "left") out.hinge = "right";
    else if (props.hinge === "right") out.hinge = "left";
    if (shortId(id).includes("chest") && (props.type === "left" || props.type === "right")) {
      out.type = props.type === "left" ? "right" : "left";
    }
    if (props.north !== undefined || props.south !== undefined) {
      out.north = props.south ?? props.north;
      out.south = props.north ?? props.south;
    }
    if (props.rotation && /^\d+$/.test(props.rotation)) {
      out.rotation = String(floorMod(8 - Number(props.rotation), 16));
    }
  }
  return formatState(id, out);
}

// Complete beds / doors / double chests matching Vitruvius Block node behavior
export function completeBlockEntries(state, completeBeds, completeDoors, completeChests) {
  const id = blockId(state);
  const s = shortId(id);
  const props = stateProperties(state);
  const extras = [];
  if (completeBeds && s.endsWith("_bed")) {
    const facing = props.facing || "north";
    const part = props.part || "foot";
    const d = DIR_VEC[facing] || DIR_VEC.north;
    if (part === "foot") {
      extras.push({ dx: d.x, dy: 0, dz: d.z, state: formatState(id, { ...props, part: "head" }) });
    } else {
      extras.push({ dx: -d.x, dy: 0, dz: -d.z, state: formatState(id, { ...props, part: "foot" }) });
    }
  }
  if (completeDoors && s.endsWith("_door")) {
    const half = props.half || "lower";
    if (half === "lower") {
      extras.push({ dx: 0, dy: 1, dz: 0, state: formatState(id, { ...props, half: "upper" }) });
    } else {
      extras.push({ dx: 0, dy: -1, dz: 0, state: formatState(id, { ...props, half: "lower" }) });
    }
  }
  if (completeChests && (s === "chest" || s === "trapped_chest") && (props.type === "left" || props.type === "right")) {
    const facing = props.facing || "north";
    // Right half is to the left when looking at the front face (standard MC convention)
    const cw = { north: { x: 1, z: 0 }, south: { x: -1, z: 0 }, east: { x: 0, z: 1 }, west: { x: 0, z: -1 } }[facing] || { x: 1, z: 0 };
    const sign = props.type === "left" ? -1 : 1;
    extras.push({
      dx: cw.x * sign, dy: 0, dz: cw.z * sign,
      state: formatState(id, { ...props, type: props.type === "left" ? "right" : "left" }),
    });
  }
  return extras;
}
