// Vitruvius AssemblyGraph model, operator metadata, ParamUi, MergeInputs, Python @param parser, and .lasm loader.

import { SCALAR_ARITY, VECTOR_SOCKETS } from "./node_math.js";

export const MAX_MERGE_INPUTS = 32;
export const MAX_SWITCH_INPUTS = 32;

export const OP_TYPES = {
  ASSEMBLY: { type: "GEOMETRY", sockets: [] },
  GEOMETRY_INPUT: { type: "GEOMETRY", sockets: [] },
  NUMBER_INPUT: { type: "NUMBER", sockets: [] },
  VECTOR_INPUT: { type: "VECTOR", sockets: [] },
  BLOCK_STATE_INPUT: { type: "BLOCK_STATE", sockets: [] },
  SURFACE_INPUT: { type: "SURFACE", sockets: [] },
  POINTS_INPUT: { type: "POINTS", sockets: [] },
  CURVE_INPUT: { type: "CURVE", sockets: [] },
  FIELD_INPUT: { type: "FIELD", sockets: [] },
  BLOCK_STATE: { type: "BLOCK_STATE", sockets: [] },
  BLOCK: { type: "GEOMETRY", sockets: ["block"] },
  SHAPE: { type: "GEOMETRY", sockets: ["size", "thickness", "param1", "param2", "block", "fill", "axis"] },
  SOURCE: { type: "GEOMETRY", sockets: [] },
  EDIT: { type: "GEOMETRY", sockets: ["geometry"] },
  TRANSFORM: { type: "GEOMETRY", sockets: ["geometry", "offset", "turns", "turnsX", "turnsZ", "pivot"] },
  ARRAY: { type: "GEOMETRY", sockets: ["geometry", "step", "count"] },
  ALIGN_TOP: { type: "GEOMETRY", sockets: ["asset", "support"] },
  MERGE: { type: "GEOMETRY", sockets: ["upper", "lower", "mask"] },
  CUT: { type: "GEOMETRY", sockets: ["geometry", "cutter"] },
  CLIP: { type: "GEOMETRY", sockets: ["geometry", "center", "direction", "distance"] },
  BOUNDS: { type: "VECTOR", sockets: ["geometry"] },
  NUMBER: { type: "NUMBER", sockets: [] },
  ADD: { type: "NUMBER", sockets: ["a", "b"] },
  SUBTRACT: { type: "NUMBER", sockets: ["a", "b"] },
  MULTIPLY: { type: "NUMBER", sockets: ["a", "b"] },
  DIVIDE: { type: "NUMBER", sockets: ["a", "b"] },
  MATH: { type: "NUMBER", sockets: ["a", "b", "c"] },
  VECTOR_MATH: { type: "VECTOR", sockets: ["vector", "other", "factor"] },
  VECTOR_MEASURE: { type: "NUMBER", sockets: ["vector", "other"] },
  VECTOR: { type: "VECTOR", sockets: ["x", "y", "z"] },
  COMPONENT: { type: "NUMBER", sockets: ["vector", "axis"] },
  SEPARATE_XYZ: { type: "NUMBER", sockets: ["vector"] },
  SURFACE: { type: "SURFACE", sockets: ["geometry", "axis", "direction"] },
  SCATTER: { type: "POINTS", sockets: ["surface", "count", "seed", "spacing", "density"] },
  MASK: { type: "SURFACE", sockets: ["geometry", "clearance"] },
  INSTANCE: { type: "GEOMETRY", sockets: ["asset", "points"] },
  SWITCH: { type: "GEOMETRY", sockets: ["index"] },
  CURVE: { type: "CURVE", sockets: [] },
  CURVE_LINE: { type: "CURVE", sockets: ["start", "end"] },
  CURVE_CIRCLE: { type: "CURVE", sockets: ["center", "radius"] },
  CURVE_POINTS: { type: "POINTS", sockets: ["curve", "spacing"] },
  CURVE_INSTANCE: { type: "GEOMETRY", sockets: ["asset", "curve", "spacing", "along"] },
  CURVE_BLOCKS: { type: "GEOMETRY", sockets: ["curve", "block"] },
  OUTPUT: { type: "GEOMETRY", sockets: ["geometry"] },
  REPEAT: { type: "GEOMETRY", sockets: ["count"] },
  RANDOM: { type: "NUMBER", sockets: ["min", "max", "seed"] },
  NULL: { type: "GEOMETRY", sockets: ["input"] },
  ASSIGN_ROLE: { type: "GEOMETRY", sockets: ["geometry"] },
  MIRROR: { type: "GEOMETRY", sockets: ["geometry", "pivot"] },
  GROUP: { type: "GEOMETRY", sockets: ["geometry", "mask", "percent", "seed"] },
  BLAST: { type: "GEOMETRY", sockets: ["geometry"] },
  REPLACE: { type: "GEOMETRY", sockets: ["geometry", "block", "percent", "seed"] },
  SHELL: { type: "GEOMETRY", sockets: ["geometry", "block", "thickness"] },
  OBJECT_MERGE: { type: "GEOMETRY", sockets: [] },
  DOT: { type: "GEOMETRY", sockets: ["input"] },
  NOISE: { type: "FIELD", sockets: ["scale", "offset", "seed", "octaves", "roughness"] },
  FIELD_MATH: { type: "FIELD", sockets: ["field", "field2", "factor"] },
  FIELD_REMAP: { type: "FIELD", sockets: ["field", "low", "high"] },
  SAMPLE_FIELD: { type: "NUMBER", sockets: ["field", "vector"] },
  FILTER_POINTS: { type: "POINTS", sockets: ["points", "field", "threshold", "seed"] },
  PAINT_BY_FIELD: { type: "GEOMETRY", sockets: ["geometry", "field"] },
  FIELD_INPUT: { type: "FIELD", sockets: [] },
  PYTHON: { type: "GEOMETRY", sockets: ["geometry", "geometry2", "curve1", "seed", "a", "b", "c"] },
  GUIDE: { type: "GEOMETRY", sockets: ["geometry", "curve", "position", "end", "radius", "show"] },
  HANDLE: { type: "GEOMETRY", sockets: ["geometry", "curve", "position", "heading", "radius", "show"] },
  HANDLE_OUTPUT: { type: "GEOMETRY", sockets: ["geometry", "in1", "in2", "in3", "in4"] },
  VALIDATE: { type: "GEOMETRY", sockets: ["geometry", "curve", "support", "position", "end", "minimum", "condition"] },
  VALIDATION_GATE: { type: "GEOMETRY", sockets: ["geometry"] },
  CURVE_MEASURE: { type: "NUMBER", sockets: ["curve", "index"] },
  CURVE_SAMPLE: { type: "VECTOR", sockets: ["curve", "distance"] },
  CURVE_TRIM: { type: "CURVE", sockets: ["curve", "along", "distance"] },
  SET_PROPERTY: { type: "GEOMETRY", sockets: ["geometry", "block"] },
  STAIR_FLIGHT: { type: "GEOMETRY", sockets: ["steps", "width", "block", "fill"] },
  SYMMETRY_ARRAY: { type: "GEOMETRY", sockets: ["geometry", "pivot"] },
};

const OP_ALIASES = {
  VALUE: "NUMBER",
  INTEGER: "NUMBER",
  SHAPE_GENERATOR: "SHAPE",
  COMBINE_XYZ: "VECTOR",
  ALIGN_TO_SIDE: "ALIGN_TOP",
  REPLACE_BLOCKS: "REPLACE",
  HOLLOW_FILL: "SHELL",
  OBJECTMERGE: "OBJECT_MERGE",
  BLOCK_MASK: "MASK",
  PAINT: "EDIT",
  STAIR: "STAIR_FLIGHT",
  REPEAT_LOOP: "REPEAT",
  ASSEMBLY_OUTPUT: "OUTPUT",
  GROUP_ASSET: "ASSEMBLY",
};

export function resolveOp(raw) {
  const key = String(raw || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (OP_TYPES[key]) return key;
  if (OP_ALIASES[key]) return OP_ALIASES[key];
  throw new Error(`Unknown node type '${raw}'`);
}

let idCounter = 1;
export function nextId() {
  return `n_${idCounter++}`;
}

export function resetIds() {
  idCounter = 1;
}

export function socketInputType(op, socket) {
  if (["a", "b", "c", "factor", "x", "y", "z", "seed", "count", "turns", "turnsX", "turnsZ", "min", "max",
    "thickness", "param1", "param2", "axis", "direction", "distance", "index", "spacing", "radius",
    "along", "percent", "clearance", "scale", "octaves", "roughness", "low", "high", "threshold", "show",
    "minimum", "condition", "steps", "width"].includes(socket)) return "NUMBER";
  if (["field", "field2", "density"].includes(socket)) return "FIELD";
  if (["offset", "step", "vector", "other", "third", "size", "center", "start", "end", "position", "heading", "pivot"].includes(socket)) return "VECTOR";
  if (socket === "curve" || socket === "curve1") return "CURVE";
  if (socket === "surface") return "SURFACE";
  if (socket === "points") return "POINTS";
  if (socket === "block" || socket === "fill") return "BLOCK_STATE";
  return "GEOMETRY";
}

export function isParameterOp(op) {
  return op && op.endsWith("_INPUT");
}

export function isPassThrough(op) {
  return op === "SWITCH" || op === "NULL" || op === "DOT";
}

export function nodeOutputType(node) {
  if (isPassThrough(node.op) && node.switchType) return node.switchType;
  return OP_TYPES[node.op]?.type || "GEOMETRY";
}

export function bodySocket(node, key) {
  return node.assembly != null && !(node.op === "REPEAT" && key === "count");
}

export function parseMergeIndex(key) {
  if (!key || !key.startsWith("in") || key.length <= 2) return -1;
  const tail = key.slice(2);
  if (tail.length > 1 && tail[0] === "0") return -1;
  if (!/^\d+$/.test(tail)) return -1;
  return Number(tail);
}

export function nodeSockets(node) {
  if (node.op === "REPEAT" && node.assembly) {
    const out = ["count"];
    for (const p of node.assembly.nodes) if (isParameterOp(p.op) && p.id !== node.loopIndex) out.push(p.id);
    return out;
  }
  if (node.assembly) {
    return node.assembly.nodes.filter((n) => isParameterOp(n.op)).map((n) => n.id);
  }
  if (node.op === "SWITCH") {
    const out = ["index"];
    const count = Math.max(1, Math.min(MAX_SWITCH_INPUTS, node.switchInputs | 0));
    for (let i = 0; i < count; i++) out.push(`in${i}`);
    return out;
  }
  if (node.op === "MERGE") {
    if ((node.mergeInputs | 0) <= 0) return ["upper", "lower", "mask"];
    const count = Math.max(2, Math.min(MAX_MERGE_INPUTS, node.mergeInputs | 0));
    const out = [];
    for (let i = 0; i < count; i++) out.push(`in${i}`);
    out.push("mask");
    return out;
  }
  if (node.op === "MATH") {
    const arity = SCALAR_ARITY[(node.math || "ADD").toUpperCase()] ?? 2;
    return ["a", "b", "c"].slice(0, arity);
  }
  if (node.op === "VECTOR_MATH") {
    return VECTOR_SOCKETS[(node.vectorMath || "ADD").toUpperCase()] || ["vector", "other"];
  }
  if (node.op === "VECTOR_MEASURE") {
    return node.vectorMeasure === "LENGTH" ? ["vector"] : ["vector", "other"];
  }
  if (node.op === "CLIP") {
    return (node.clipMode || "AXES") === "PLANE" ? OP_TYPES.CLIP.sockets : ["geometry", "center"];
  }
  if (node.op === "PYTHON") {
    const params = parsePyParams(node.code);
    if (params.length === 0) return OP_TYPES.PYTHON.sockets;
    const keys = ["geometry", "geometry2", "curve1", "seed"];
    if (params.some((p) => p.name === "curve1")) keys.splice(2, 1);
    for (const p of params) keys.push(p.name);
    return keys;
  }
  return OP_TYPES[node.op]?.sockets || [];
}

export function nodeSocketLabel(node, key) {
  if (bodySocket(node, key)) {
    const p = findInGraphById(node.assembly, key);
    return p ? p.name : key;
  }
  if (node.op === "PYTHON") {
    const found = parsePyParams(node.code).find((p) => p.name === key);
    if (found) return found.label;
  }
  return key;
}

export function nodeInputType(node, key) {
  if (bodySocket(node, key)) {
    const p = findInGraphById(node.assembly, key);
    return p ? nodeOutputType(p) : "GEOMETRY";
  }
  if (node.op === "CLIP" && key === "direction") return "VECTOR";
  if (node.op === "SWITCH" && key !== "index") return nodeOutputType(node);
  if (node.op === "NULL" || node.op === "DOT") return nodeOutputType(node);
  if (node.op === "PYTHON") {
    if (key === "geometry" || key === "geometry2") return "GEOMETRY";
    if (key === "seed" || key === "a" || key === "b" || key === "c") return "NUMBER";
    const found = parsePyParams(node.code).find((p) => p.name === key);
    if (found) return found.type === "BLOCK" ? "BLOCK_STATE" : "NUMBER";
    if (key === "curve1") return "CURVE";
  }
  return socketInputType(node.op, key);
}

export function sourceId(wire) {
  if (!wire) return null;
  const idx = wire.indexOf("#");
  return idx >= 0 ? wire.slice(0, idx) : wire;
}

export function sourceIndex(wire) {
  if (!wire) return 0;
  const idx = wire.indexOf("#");
  return idx >= 0 ? Number(wire.slice(idx + 1)) || 0 : 0;
}

export function createNode(op, name) {
  const n = {
    id: nextId(),
    op,
    name: name || op,
    block: "minecraft:oak_planks",
    path: "",
    measure: "size",
    value: 1,
    axis: 1,
    turns: 0,
    turnsX: 0,
    turnsZ: 0,
    count: 3,
    seed: 0,
    alignmentSide: "TOP",
    clipMode: "AXES",
    clipRelativeToBounds: true,
    clipKeepPositive: true,
    clipX: "OFF",
    clipY: "KEEP_NEGATIVE",
    clipZ: "OFF",
    shape: "BOX",
    fill: "",
    thickness: 0,
    param1: 0,
    param2: 0,
    connectPanes: false,
    completeBeds: op === "BLOCK",
    completeChests: false,
    singleDoorHalf: false,
    invertMask: false,
    properties: "",
    stairSteps: 8,
    stairWidth: 3,
    stairLandingStart: 0,
    stairLandingEnd: 0,
    stairSolid: true,
    stairFacing: "east",
    vector: { x: 0, y: 0, z: 0 },
    otherVector: { x: 0, y: 0, z: 0 },
    thirdVector: { x: 0, y: 0, z: 0 },
    mathA: 0,
    mathC: 1,
    mathClamp: false,
    math: "ADD",
    vectorMath: "ADD",
    vectorMeasure: "DOT_PRODUCT",
    inputs: {},
    refs: {},
    integer: false,
    switchType: "GEOMETRY",
    switchInputs: 2,
    mergeInputs: 0,
    paramUi: null,
    assembly: null,
    loopIndex: null,
    feedback: false,
    randomInteger: false,
    bypassed: false,
    group: "",
    match: "",
    useBox: false,
    keep: true,
    keepOnly: false,
    keepProperties: true,
    atEdge: true,
    shareMiddle: false,
    pivot: { x: 0, y: 0, z: 0 },
    usePivot: op === "SYMMETRY_ARRAY",
    pivotCenter: false,
    symmetryMode: "ROTATE_4",
    fillInside: false,
    perLayer: false,
    code: "",
    pyParams: {},
    noise: "PERLIN",
    noiseScale: 16,
    roughness: 0.5,
    octaves: 3,
    noiseFlat: false,
    noiseRidged: false,
    role: "DIG",
    randomTurns: false,
    eachPiece: false,
    pattern: "",
    faces: 0,
  };
  if (op === "MATH" || op === "SWITCH") n.value = 0;
  if (op === "RANDOM") { n.mathA = 0; n.value = 1; }
  if (op === "GROUP" || op === "REPLACE") n.value = 100;
  if (op === "MIRROR") n.axis = 0;
  if (op === "GROUP") n.group = "group1";
  if (op === "REPLACE") { n.match = "minecraft:stone_bricks"; n.block = "minecraft:mossy_stone_bricks"; }
  if (op === "SET_PROPERTY") { n.block = ""; }
  if (op === "SHELL") { n.thickness = 1; n.block = "minecraft:stone"; }
  if (op === "BLOCK_STATE" || op === "BLOCK_STATE_INPUT") n.block = "minecraft:oak_planks";
  if (op === "SHAPE") { n.vector = { x: 5, y: 5, z: 5 }; n.thickness = 1; n.fill = ""; }
  if (op === "ARRAY") { n.vector = { x: 1, y: 0, z: 0 }; }
  if (op === "ASSEMBLY" || op === "REPEAT") {
    n.assembly = createGraph();
  }
  return n;
}

export function createGraph() {
  const g = { nodes: [], output: null, boxes: [] };
  const out = createNode("OUTPUT", "Assembly Output");
  g.nodes.push(out);
  g.output = out.id;
  return g;
}

export function findInGraphById(g, id) {
  return g?.nodes.find((n) => n.id === id) || null;
}

export function findInGraph(g, key) {
  if (!g || !key) return null;
  const k = sourceId(String(key).trim());
  let found = g.nodes.find((n) => n.id === k);
  if (found) return found;
  const exact = g.nodes.filter((n) => n.name === k);
  if (exact.length === 1) return exact[0];
  const ci = g.nodes.filter((n) => n.name.toLowerCase() === k.toLowerCase());
  if (ci.length === 1) return ci[0];
  if (k.length >= 4) {
    const pre = g.nodes.filter((n) => n.id.startsWith(k));
    if (pre.length === 1) return pre[0];
  }
  return null;
}

export function findByRefStep(g, step) {
  return g.nodes.find((n) => n.id === step) || g.nodes.find((n) => n.name === step) || null;
}

export function clampParamUi(ui, value, integer) {
  let v = Number.isFinite(value) ? value : 0;
  if (integer) v = Math.round(v);
  if (ui) {
    if (integer && ui.min != null && ui.max != null) {
      const lo = Math.ceil(ui.min), hi = Math.floor(ui.max);
      if (lo <= hi) {
        const c = Math.max(lo, Math.min(hi, v));
        return c === 0 ? 0 : c;
      }
    }
    if (ui.min != null) v = Math.max(ui.min, v);
    if (ui.max != null) v = Math.min(ui.max, v);
    if (integer) v = Math.round(v);
  }
  return v === 0 ? 0 : v;
}

export function parseRefKey(step) {
  const dot = step.lastIndexOf(".");
  if (dot > 0 && dot === step.length - 2) {
    const ax = "xyz".indexOf(step[dot + 1].toLowerCase());
    if (ax >= 0) return { name: step.slice(0, dot), component: ax };
  }
  return { name: step, component: -1 };
}

export function nodeHasValueParam(op) {
  return op === "NUMBER" || op === "NUMBER_INPUT" || op === "VECTOR_INPUT" || op === "BLOCK_STATE" || op === "BLOCK_STATE_INPUT";
}

export function nodeHasParam(node, key) {
  if (key === "value" && nodeHasValueParam(node.op)) return true;
  if (nodeSockets(node).includes(key)) {
    const t = nodeInputType(node, key);
    return t === "NUMBER" || t === "VECTOR" || t === "BLOCK_STATE";
  }
  return false;
}

export function nodeParamType(node, key) {
  if (key === "value" && nodeHasValueParam(node.op)) return nodeOutputType(node);
  return nodeInputType(node, key);
}

// ------------------------------------------------------------------ Python # @param parser

const RESERVED_PY = new Set(["geo", "geo1", "geo2", "geometry", "geometry2", "seed", "new_geo", "noise", "hash"]);
const pyParamCache = new Map();

function tokenizeDirective(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (i >= s.length) break;
    const c = s[i];
    if (c === '"' || c === "'") {
      i++;
      let buf = "";
      while (i < s.length && s[i] !== c) {
        if (s[i] === "\\" && i + 1 < s.length) i++;
        buf += s[i++];
      }
      if (i < s.length) i++;
      out.push(buf);
    } else {
      const start = i;
      while (i < s.length && !/\s/.test(s[i])) i++;
      out.push(s.slice(start, i));
    }
  }
  return out;
}

function prettifyName(name) {
  return name.split(/_+/).filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1)).join(" ") || name;
}

export function parseBool(s, fallback = false) {
  if (s == null || String(s).trim() === "") return fallback;
  const t = String(s).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(t)) return true;
  if (["false", "0", "no", "off"].includes(t)) return false;
  const n = Number(t);
  return Number.isFinite(n) ? n !== 0 : fallback;
}

export function parsePyParams(code) {
  if (!code || !code.includes("@param")) return [];
  const cached = pyParamCache.get(code);
  if (cached) return cached;
  const out = [];
  const seen = new Set();
  for (const rawLine of code.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("#")) continue;
    const rest = line.slice(1).trim();
    if (!rest.startsWith("@param")) continue;
    if (rest.length > 6 && !/\s/.test(rest[6])) continue;
    const toks = tokenizeDirective(rest.slice(6));
    if (toks.length < 2) continue;
    const name = toks[0];
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || RESERVED_PY.has(name) || seen.has(name)) continue;
    const tLow = toks[1].toLowerCase();
    let type = null;
    if (tLow === "int" || tLow === "integer") type = "INT";
    else if (tLow === "float" || tLow === "number") type = "FLOAT";
    else if (tLow === "bool" || tLow === "boolean" || tLow === "toggle") type = "BOOL";
    else if (["choice", "enum", "dropdown", "menu"].includes(tLow)) type = "CHOICE";
    else if (["block", "block_state", "blockstate"].includes(tLow)) type = "BLOCK";
    if (!type) continue;
    seen.add(name);
    const label = toks.length >= 3 && toks[2] ? toks[2] : prettifyName(name);
    const args = toks.slice(3);
    if (type === "INT" || type === "FLOAT") {
      const def = args[0] ?? "0";
      let min = args.length >= 2 && Number.isFinite(Number(args[1])) ? Number(args[1]) : null;
      let max = args.length >= 3 && Number.isFinite(Number(args[2])) ? Number(args[2]) : null;
      if (min != null && max != null && max < min) [min, max] = [max, min];
      out.push({ name, type, label, defaultValue: def, min, max, choices: [] });
    } else if (type === "BOOL") {
      const def = parseBool(args[0], false) ? "true" : "false";
      out.push({ name, type, label, defaultValue: def, min: 0, max: 1, choices: [] });
    } else if (type === "CHOICE") {
      const choices = [];
      let defSpec = null;
      for (const a of args) {
        if (a.startsWith("default=")) defSpec = a.slice(8);
        else choices.push(a);
      }
      if (choices.length === 0) continue;
      let defIdx = 0;
      if (defSpec != null) {
        const n = Number(defSpec);
        if (Number.isFinite(n) && defSpec.trim() !== "") defIdx = Math.max(0, Math.min(choices.length - 1, Math.round(n)));
        else {
          const found = choices.findIndex((c) => c.toLowerCase() === defSpec.toLowerCase());
          if (found >= 0) defIdx = found;
        }
      }
      out.push({ name, type, label, defaultValue: String(defIdx), min: 0, max: choices.length - 1, choices });
    } else if (type === "BLOCK") {
      out.push({ name, type, label, defaultValue: args[0] ?? "", min: null, max: null, choices: [] });
    }
  }
  if (pyParamCache.size > 64) pyParamCache.clear();
  pyParamCache.set(code, out);
  return out;
}

export function pyParamDouble(param, raw) {
  const s = raw != null ? raw : param.defaultValue;
  let v;
  if (param.type === "BOOL") v = parseBool(s, parseBool(param.defaultValue, false)) ? 1 : 0;
  else if (param.type === "CHOICE") {
    const n = Number(s);
    if (Number.isFinite(n) && String(s).trim() !== "") v = n;
    else {
      const idx = param.choices.findIndex((c) => c.toLowerCase() === String(s).toLowerCase());
      v = idx >= 0 ? idx : 0;
    }
  } else {
    const n = Number(s);
    v = Number.isFinite(n) ? n : (Number(param.defaultValue) || 0);
  }
  if (param.min != null) v = Math.max(param.min, v);
  if (param.max != null) v = Math.min(param.max, v);
  if (param.type === "INT" || param.type === "CHOICE") v = Math.round(v);
  return v;
}

// Normalize a parsed JSON .lasm graph (filling missing defaults cleanly)
export function normalizeLasmGraph(rawGraph) {
  const g = {
    nodes: (rawGraph.nodes || []).map((rn) => {
      const op = resolveOp(rn.op);
      const n = { ...createNode(op, rn.name || op), ...rn, op };
      n.vector = rn.vector ? { x: +rn.vector.x || 0, y: +rn.vector.y || 0, z: +rn.vector.z || 0 } : n.vector;
      n.otherVector = rn.otherVector ? { x: +rn.otherVector.x || 0, y: +rn.otherVector.y || 0, z: +rn.otherVector.z || 0 } : n.otherVector;
      n.thirdVector = rn.thirdVector ? { x: +rn.thirdVector.x || 0, y: +rn.thirdVector.y || 0, z: +rn.thirdVector.z || 0 } : n.thirdVector;
      n.pivot = rn.pivot ? { x: +rn.pivot.x || 0, y: +rn.pivot.y || 0, z: +rn.pivot.z || 0 } : n.pivot;
      n.inputs = { ...(rn.inputs || {}) };
      n.refs = { ...(rn.refs || {}) };
      n.pyParams = { ...(rn.pyParams || {}) };
      n.paramUi = rn.paramUi ? { folder: "", tooltip: "", unit: "", step: 0, readOnly: false, min: null, max: null, ...rn.paramUi } : null;
      n.assembly = rn.assembly ? normalizeLasmGraph(rn.assembly) : null;
      return n;
    }),
    output: rawGraph.output,
    boxes: rawGraph.boxes || [],
  };
  if (!g.output) {
    const out = g.nodes.find((n) => n.op === "OUTPUT");
    if (out) g.output = out.id;
  }
  return g;
}

export function loadLasm(jsonText) {
  const obj = typeof jsonText === "string" ? JSON.parse(jsonText) : jsonText;
  if (!obj.graph) throw new Error("This .lasm file has no procedural graph");
  return { name: obj.name || "Assembly", graph: normalizeLasmGraph(obj.graph), meta: obj.asset || null };
}
