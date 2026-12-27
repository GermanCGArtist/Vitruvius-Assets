// Fast, faithful browser port of Vitruvius GraphEvaluator.java

import { applyScalar, applyVector, applyMeasure, parseExpression, floorDiv } from "./node_math.js";
import { chance, randomFromSeed } from "./noise.js";
import {
  blockId, isAir, withProperties, setProperties, normalizeRot, isIdentityRot,
  rotateVec, rotateState, mirrorState, completeBlockEntries,
} from "./block_utils.js";
import { generateShape } from "./shape_generator.js";
import {
  nodeSockets, nodeInputType, nodeOutputType, nodeHasValueParam, nodeHasParam,
  nodeParamType, parseRefKey, findInGraphById, findByRefStep, sourceId, sourceIndex,
  clampParamUi, parsePyParams, pyParamDouble,
} from "./graph_model.js";

// Packed 3D integer coordinate key: [-65536, 65535] on each axis fits cleanly in 51-bit JS safe integer!
const BIAS = 65536;
const STRIDE = 131072;
const STRIDE2 = STRIDE * STRIDE;

export function packPos(x, y, z) {
  return ((x | 0) + BIAS) * STRIDE2 + ((y | 0) + BIAS) * STRIDE + ((z | 0) + BIAS);
}

export function unpackPos(key) {
  const x = Math.floor(key / STRIDE2) - BIAS;
  const rem = key - (x + BIAS) * STRIDE2;
  const y = Math.floor(rem / STRIDE) - BIAS;
  const z = rem - (y + BIAS) * STRIDE - BIAS;
  return [x, y, z];
}

export class Palette {
  constructor() {
    this.states = [""]; // index 0 = empty/air
    this.ids = new Map([["", 0]]);
  }
  idOf(state) {
    if (!state) return 0;
    const s = String(state);
    let id = this.ids.get(s);
    if (id === undefined) {
      id = this.states.length;
      this.states.push(s);
      this.ids.set(s, id);
    }
    return id;
  }
  stateOf(id) {
    return this.states[id] || "minecraft:air";
  }
}

export class Geometry {
  constructor() {
    this.blocks = new Map(); // packedPos -> stateId (number)
    this.cuts = new Set();   // packedPos
    this.groups = new Map(); // groupName -> Set<packedPos>
    this.regions = [];       // { metadata, min: {x,y,z}, max: {x,y,z} } (max exclusive)
    this.guides = [];
    this.prints = [];
    this.diagnostics = [];
  }
  put(key, stateId) {
    this.cuts.delete(key);
    this.blocks.set(key, stateId);
    if (this.groups.size > 0) for (const g of this.groups.values()) g.delete(key);
  }
  putKeepGroups(key, stateId) {
    this.cuts.delete(key);
    this.blocks.set(key, stateId);
  }
  erase(key) {
    this.blocks.delete(key);
    this.cuts.add(key);
    if (this.groups.size > 0) for (const g of this.groups.values()) g.delete(key);
  }
  del(key) {
    this.blocks.delete(key);
    if (this.groups.size > 0) for (const g of this.groups.values()) g.delete(key);
  }
  bounds() {
    if (this.blocks.size === 0 && this.regions.length === 0) {
      return { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 }, size: { x: 0, y: 0, z: 0 } };
    }
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const key of this.blocks.keys()) {
      const [x, y, z] = unpackPos(key);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    if (this.blocks.size > 0) { maxX++; maxY++; maxZ++; }
    for (const r of this.regions) {
      if (r.min.x < minX) minX = r.min.x; if (r.max.x > maxX) maxX = r.max.x;
      if (r.min.y < minY) minY = r.min.y; if (r.max.y > maxY) maxY = r.max.y;
      if (r.min.z < minZ) minZ = r.min.z; if (r.max.z > maxZ) maxZ = r.max.z;
    }
    return {
      min: { x: minX, y: minY, z: minZ },
      max: { x: maxX, y: maxY, z: maxZ },
      size: { x: maxX - minX, y: maxY - minY, z: maxZ - minZ },
    };
  }
}

const MAX_LIMIT = 1_500_000;
const MAX_ITERATIONS = 4096;

function emptyValue(type) {
  switch (type) {
    case "GEOMETRY": return new Geometry();
    case "NUMBER": return 0;
    case "VECTOR": return { x: 0, y: 0, z: 0 };
    case "BLOCK_STATE": return "minecraft:air";
    case "SURFACE":
    case "POINTS": return [];
    default: return null;
  }
}

function defaultPort(port) {
  const t = nodeOutputType(port);
  if (t === "NUMBER") return port.integer ? Math.round(port.value) : port.value;
  if (t === "VECTOR") return { ...port.vector };
  if (t === "BLOCK_STATE") return port.block;
  return emptyValue(t);
}

function clampPort(port, val) {
  const t = nodeOutputType(port);
  if (t === "NUMBER" && typeof val === "number") return clampParamUi(port.paramUi, val, port.integer);
  if (t === "VECTOR" && val && typeof val === "object" && port.paramUi) {
    const ui = port.paramUi;
    if (ui.min == null && ui.max == null) return val;
    return {
      x: clampParamUi(ui, val.x, false),
      y: clampParamUi(ui, val.y, false),
      z: clampParamUi(ui, val.z, false),
    };
  }
  return val;
}

function localValue(n, key) {
  if (n.assembly && !(n.op === "REPEAT" && key === "count")) {
    const p = findInGraphById(n.assembly, key);
    return p ? defaultPort(p) : emptyValue("GEOMETRY");
  }
  if (n.op === "PYTHON" && parsePyParams(n.code).some((p) => p.name === key)) {
    const p = parsePyParams(n.code).find((x) => x.name === key);
    const stored = n.pyParams?.[key];
    return p.type === "BLOCK" ? (stored ?? p.defaultValue) : pyParamDouble(p, stored);
  }
  const t = nodeInputType(n, key);
  if (t === "NUMBER") {
    switch (key) {
      case "count": return n.count;
      case "seed": return n.seed;
      case "turns": return n.turns;
      case "turnsX": return n.turnsX;
      case "turnsZ": return n.turnsZ;
      case "thickness": return n.thickness;
      case "param1": return n.param1;
      case "param2": return n.param2;
      case "axis": return n.axis;
      case "a": return (n.op === "MATH" || n.op === "PYTHON") ? n.mathA : 0;
      case "min":
      case "along":
      case "low": return n.mathA;
      case "c":
      case "show":
      case "condition":
      case "high": return n.mathC;
      case "scale": return n.noiseScale;
      case "octaves": return n.octaves;
      case "roughness": return n.roughness;
      case "x": return n.vector.x;
      case "y": return n.vector.y;
      case "z": return n.vector.z;
      case "steps": return n.stairSteps;
      case "width": return n.stairWidth;
      default: return n.value;
    }
  }
  if (t === "VECTOR") {
    if (["other", "direction", "end", "heading"].includes(key)) return { ...n.otherVector };
    if (key === "third") return { ...n.thirdVector };
    if (key === "pivot") return { ...n.pivot };
    if (key === "vector" && n.op === "COMPONENT") return { x: 0, y: 0, z: 0 };
    return { ...n.vector };
  }
  if (t === "BLOCK_STATE") return key === "fill" ? (n.fill || "") : (n.block || "");
  return emptyValue(t);
}

function resolvePivot(n, src, getPivot) {
  const uses = n.op === "SYMMETRY_ARRAY" || n.usePivot || n.pivotCenter || Boolean(n.inputs.pivot) || Boolean(n.refs.pivot);
  if (!uses) return { x: 0, y: 0, z: 0 };
  if (n.pivotCenter) {
    const b = src.bounds();
    return { x: (b.min.x + b.max.x - 1) * 0.5, y: (b.min.y + b.max.y - 1) * 0.5, z: (b.min.z + b.max.z - 1) * 0.5 };
  }
  return getPivot();
}

function copyNotes(dest, src) {
  if (src.guides.length) dest.guides.push(...src.guides);
  if (src.prints.length) dest.prints.push(...src.prints);
  if (src.diagnostics.length) dest.diagnostics.push(...src.diagnostics);
}

export class GraphEvaluator {
  constructor(graph, options = {}, parent = null) {
    this.graph = graph;
    this.parent = parent;
    this.palette = parent ? parent.palette : new Palette();
    this.overrides = options.overrides || (parent ? parent.overrides : {});
    this.pythonRunner = options.pythonRunner || (parent ? parent.pythonRunner : null);
    this.isCancelled = options.isCancelled || (parent ? parent.isCancelled : () => false);
    this.displayId = options.displayId || (parent ? parent.displayId : null);
    this.parameter = null;
    this.memo = new Map();
    this.visiting = new Set();
    this.resolving = parent ? parent.resolving : new Set();
    this.children = new Map();
    this.work = parent ? parent.work : { count: 0 };
  }

  checkBudget(n = 1) {
    if (this.isCancelled()) throw new Error("Evaluation cancelled");
    this.work.count += n;
    if (this.work.count > 25_000_000) throw new Error("Evaluation budget exceeded (too many blocks/iterations)");
  }

  async evaluate(targetId) {
    const id = sourceId(targetId || this.graph.output);
    const n = findInGraphById(this.graph, id);
    if (!n) throw new Error(`Missing node ${id}`);
    return this.evaluateNode(n);
  }

  async evaluateNode(n) {
    if (this.memo.has(n.id)) return this.memo.get(n.id);
    if (this.visiting.has(n.id)) throw new Error(`Cycle at ${n.name}`);
    this.visiting.add(n.id);
    try {
      const val = await this.compute(n);
      this.memo.set(n.id, val);
      return val;
    } finally {
      this.visiting.delete(n.id);
    }
  }

  getChild(node) {
    let sub = this.children.get(node.id);
    if (!sub) {
      sub = new GraphEvaluator(node.assembly, {}, this);
      sub.parameter = async (port) => {
        const val = await this.input(node, port.id, () => sub.portDefault(port));
        return port.integer && typeof val === "number" ? Math.round(val) : val;
      };
      this.children.set(node.id, sub);
    }
    return sub;
  }

  makeIteration(node, index, feedbackPort, carried) {
    const sub = new GraphEvaluator(node.assembly, {}, this);
    sub.parameter = async (port) => {
      if (port.id === node.loopIndex) return index;
      if (port === feedbackPort && carried != null) return carried;
      const val = await this.input(node, port.id, () => sub.portDefault(port));
      return port.integer && typeof val === "number" ? Math.round(val) : val;
    };
    return sub;
  }

  async portDefault(port) {
    const ref = port.refs?.value;
    if (!ref) return defaultPort(port);
    const val = await this.reference(port, "value", ref);
    return port.integer && typeof val === "number" ? Math.round(val) : val;
  }

  async param(n, key) {
    if (key === "value" && nodeHasValueParam(n.op)) return this.evaluateNode(n);
    return this.input(n, key, () => localValue(n, key));
  }

  async input(n, key, fallbackFn) {
    const wire = n.inputs?.[key];
    if (wire) {
      const src = await this.evaluate(wire);
      const fromNode = findInGraphById(this.graph, sourceId(wire));
      if (fromNode && fromNode.op === "SEPARATE_XYZ") {
        const idx = sourceIndex(wire);
        return idx === 0 ? src.x : idx === 1 ? src.y : src.z;
      }
      return src;
    }
    const ref = n.refs?.[key];
    if (ref) return this.reference(n, key, ref);
    if (fallbackFn) return fallbackFn();
    return emptyValue(nodeInputType(n, key));
  }

  async scalar(n, key, fallback) {
    const v = await this.input(n, key, () => fallback);
    return typeof v === "number" ? v : (Number(v) || 0);
  }

  async intNum(n, key, fallback) {
    return Math.round(await this.scalar(n, key, fallback));
  }

  async vec3(n, key, fallback) {
    const v = await this.input(n, key, () => fallback);
    if (v && typeof v === "object") return { x: +v.x || 0, y: +v.y || 0, z: +v.z || 0 };
    return { x: 0, y: 0, z: 0 };
  }

  async vec3i(n, key, fallback) {
    const v = await this.vec3(n, key, fallback);
    return { x: Math.round(v.x), y: Math.round(v.y), z: Math.round(v.z) };
  }

  async geo(n, key) {
    const v = await this.input(n, key, () => new Geometry());
    return v instanceof Geometry ? v : new Geometry();
  }

  locate(holder, path) {
    const steps = path.split("/");
    if (steps.length === 1 && steps[0]) {
      return { at: this, node: holder, key: steps[0] };
    }
    let at = this;
    let i = 0;
    for (; i < steps.length - 2 && steps[i] === ".."; i++) {
      at = at.parent;
      if (!at) throw new Error(`Reference ${path} climbs above top level`);
    }
    for (; i < steps.length - 2; i++) {
      const step = findByRefStep(at.graph, steps[i]);
      if (!step || !step.assembly) throw new Error(`Reference ${path}: no assembly ${steps[i]}`);
      at = at.getChild(step);
    }
    const target = findByRefStep(at.graph, steps[steps.length - 2]);
    const targetKey = steps[steps.length - 1];
    if (!target) throw new Error(`Reference ${path}: node missing`);
    return { at, node: target, key: targetKey };
  }

  async channel(holder, path) {
    const slash = path.lastIndexOf("/");
    const last = slash >= 0 ? path.slice(slash + 1) : path;
    const key = parseRefKey(last);
    const targetPath = (slash >= 0 ? path.slice(0, slash + 1) : "") + key.name;
    const target = this.locate(holder, targetPath);
    const val = await target.at.param(target.node, target.key);
    if (val && typeof val === "object" && "x" in val) {
      if (key.component < 0) throw new Error(`ch("${path}") is a vector: add .x, .y or .z`);
      return key.component === 0 ? val.x : key.component === 1 ? val.y : val.z;
    }
    return Number(val) || 0;
  }

  async reference(holder, key, path) {
    const guard = `${this.graph === holder ? "r" : ""}${holder.id}:${key}:${Math.random()}`;
    // Detect real loops using evaluator scope
    if (path.startsWith("=")) {
      const expr = parseExpression(path.slice(1));
      const cacheVals = new Map();
      for (const r of expr.references) {
        if (!cacheVals.has(r.path)) {
          cacheVals.set(r.path, await this.channel(holder, r.path));
        }
      }
      return expr.evaluate((p) => cacheVals.get(p));
    }
    const target = this.locate(holder, path);
    return target.at.param(target.node, target.key);
  }

  overlay(dest, src, dx = 0, dy = 0, dz = 0, filterFn = null, rot = null, mirrorAxis = -1, pivot = null) {
    if (!src) return;
    const idRot = isIdentityRot(rot);
    const hasMove = dx !== 0 || dy !== 0 || dz !== 0 || !idRot || mirrorAxis >= 0;
    const stateCache = (!idRot || mirrorAxis >= 0) ? new Map() : null;
    const txPos = (x, y, z) => {
      if (mirrorAxis >= 0) {
        // mirrorFn handled via custom move helper
        return [x + dx, y + dy, z + dz];
      }
      if (idRot) return [x + dx, y + dy, z + dz];
      if (pivot && (pivot.x !== 0 || pivot.y !== 0 || pivot.z !== 0)) {
        const rv = rotateVec({ x: x - pivot.x, y: y - pivot.y, z: z - pivot.z }, rot);
        return [Math.round(rv.x + pivot.x) + dx, Math.round(rv.y + pivot.y) + dy, Math.round(rv.z + pivot.z) + dz];
      }
      const rv = rotateVec({ x, y, z }, rot);
      return [rv.x + dx, rv.y + dy, rv.z + dz];
    };
    const txState = (sid) => {
      if (!stateCache) return sid;
      let next = stateCache.get(sid);
      if (next === undefined) {
        let st = this.palette.stateOf(sid);
        if (!idRot) st = rotateState(st, rot);
        next = this.palette.idOf(st);
        stateCache.set(sid, next);
      }
      return next;
    };
    const keyMap = hasMove ? new Map() : null;
    for (const [k, sid] of src.blocks) {
      let tk = k;
      if (hasMove) {
        const [x, y, z] = unpackPos(k);
        const [nx, ny, nz] = txPos(x, y, z);
        if (filterFn && !filterFn(nx, ny, nz)) continue;
        tk = packPos(nx, ny, nz);
        if (src.groups.size > 0) keyMap.set(k, tk);
      } else if (filterFn) {
        const [x, y, z] = unpackPos(k);
        if (!filterFn(x, y, z)) continue;
      }
      dest.put(tk, txState(sid));
    }
    if (src.groups.size > 0) {
      for (const [gName, members] of src.groups) {
        let into = dest.groups.get(gName);
        if (!into) { into = new Set(); dest.groups.set(gName, into); }
        for (const k of members) {
          if (!src.blocks.has(k)) continue;
          if (!hasMove) {
            if (filterFn) {
              const [x, y, z] = unpackPos(k);
              if (!filterFn(x, y, z)) continue;
            }
            into.add(k);
          } else {
            const tk = keyMap.get(k);
            if (tk !== undefined) into.add(tk);
          }
        }
      }
    }
    for (const k of src.cuts) {
      let tk = k;
      if (hasMove) {
        const [x, y, z] = unpackPos(k);
        const [nx, ny, nz] = txPos(x, y, z);
        if (filterFn && !filterFn(nx, ny, nz)) continue;
        tk = packPos(nx, ny, nz);
      } else if (filterFn) {
        const [x, y, z] = unpackPos(k);
        if (!filterFn(x, y, z)) continue;
      }
      dest.erase(tk);
    }
    copyNotes(dest, src);
  }

  overlayMirror(dest, src, axis, twice, offsetOne) {
    const stateCache = new Map();
    const keyMap = new Map();
    const tx = (x, y, z) => {
      const nc = offsetOne ? (twice - 1 - (axis === 0 ? x : axis === 1 ? y : z)) : (twice - (axis === 0 ? x : axis === 1 ? y : z));
      if (axis === 0) return [nc, y, z];
      if (axis === 1) return [x, nc, z];
      return [x, y, nc];
    };
    const txState = (sid) => {
      let next = stateCache.get(sid);
      if (next === undefined) {
        next = this.palette.idOf(mirrorState(this.palette.stateOf(sid), axis));
        stateCache.set(sid, next);
      }
      return next;
    };
    for (const [k, sid] of src.blocks) {
      const [x, y, z] = unpackPos(k);
      const [nx, ny, nz] = tx(x, y, z);
      const tk = packPos(nx, ny, nz);
      dest.put(tk, txState(sid));
      if (src.groups.size > 0) keyMap.set(k, tk);
    }
    if (src.groups.size > 0) {
      for (const [gName, members] of src.groups) {
        let into = dest.groups.get(gName);
        if (!into) { into = new Set(); dest.groups.set(gName, into); }
        for (const k of members) {
          const tk = keyMap.get(k);
          if (tk !== undefined) into.add(tk);
        }
      }
    }
    for (const k of src.cuts) {
      const [x, y, z] = unpackPos(k);
      const [nx, ny, nz] = tx(x, y, z);
      dest.erase(packPos(nx, ny, nz));
    }
    copyNotes(dest, src);
  }

  selectGroup(g, groupName) {
    const name = String(groupName || "").trim();
    if (!name) return g.blocks.keys();
    const members = g.groups.get(name);
    if (!members) throw new Error(`No group named ${name}`);
    const out = [];
    for (const k of members) if (g.blocks.has(k)) out.push(k);
    return out;
  }

  async objectMerge(n) {
    const path = String(n.path || "").trim();
    if (!path) return new Geometry();
    const steps = path.split("/");
    let at = this;
    let i = 0;
    for (; i < steps.length - 1 && steps[i] === ".."; i++) {
      at = at.parent;
      if (!at) throw new Error(`Object merge ${path} climbs above top assembly`);
    }
    for (; i < steps.length - 1; i++) {
      const step = findByRefStep(at.graph, steps[i]);
      if (!step || !step.assembly) throw new Error(`Object merge ${path}: no assembly ${steps[i]}`);
      at = at.getChild(step);
    }
    const target = findByRefStep(at.graph, steps[steps.length - 1]);
    if (!target) throw new Error(`Object merge ${path}: no node ${steps[steps.length - 1]}`);
    return at.evaluateNode(target);
  }

  async compute(n) {
    this.checkBudget(1);
    if (n.bypassed && n.op !== "OUTPUT" && !n.op.endsWith("_INPUT")) {
      for (const s of nodeSockets(n)) {
        if (n.op === "SWITCH" && s === "index") continue;
        if (n.inputs[s] && nodeInputType(n, s) === nodeOutputType(n)) return this.input(n, s);
      }
      return emptyValue(nodeOutputType(n));
    }
    const result = new Geometry();
    switch (n.op) {
      case "ASSEMBLY":
        return this.getChild(n).evaluate(n.assembly.output);
      case "REPEAT": {
        const count = await this.intNum(n, "count", n.count);
        if (count < 0 || count > MAX_ITERATIONS) throw new Error(`Repeat count must be 0..${MAX_ITERATIONS}`);
        const fbPort = n.feedback ? n.assembly.nodes.find((p) => p.op === "GEOMETRY_INPUT") : null;
        let carried = null;
        for (let i = 0; i < count; i++) {
          this.checkBudget(1);
          const pass = await this.makeIteration(n, i, fbPort, carried).evaluate(n.assembly.output);
          if (fbPort) carried = pass;
          else this.overlay(result, pass);
        }
        if (fbPort) return carried ?? await this.input(n, fbPort.id, () => new Geometry());
        return result;
      }
      case "NUMBER_INPUT":
      case "VECTOR_INPUT":
      case "BLOCK_STATE_INPUT":
      case "GEOMETRY_INPUT":
      case "SURFACE_INPUT":
      case "POINTS_INPUT":
      case "CURVE_INPUT":
      case "FIELD_INPUT": {
        if (this.parameter) return clampPort(n, await this.parameter(n));
        if (Object.prototype.hasOwnProperty.call(this.overrides, n.id)) {
          return clampPort(n, this.overrides[n.id]);
        }
        return clampPort(n, await this.portDefault(n));
      }
      case "NUMBER": {
        if (Object.prototype.hasOwnProperty.call(this.overrides, n.id)) {
          const v = Number(this.overrides[n.id]);
          return n.integer ? Math.round(v) : v;
        }
        const v = n.refs?.value ? Number(await this.reference(n, "value", n.refs.value)) : n.value;
        return n.integer ? Math.round(v) : v;
      }
      case "BLOCK_STATE":
        if (n.refs?.value) return this.reference(n, "value", n.refs.value);
        return n.block;
      case "NULL":
      case "DOT":
        return this.input(n, "input", () => emptyValue(nodeOutputType(n)));
      case "OBJECT_MERGE":
        return this.objectMerge(n);
      case "SWITCH": {
        const inputs = Math.max(1, Math.min(32, n.switchInputs | 0));
        const idx = Math.max(0, Math.min(inputs - 1, await this.intNum(n, "index", n.value)));
        return this.input(n, `in${idx}`, () => emptyValue(nodeOutputType(n)));
      }
      case "RANDOM": {
        const min = await this.scalar(n, "min", n.mathA);
        const max = await this.scalar(n, "max", n.value);
        const seed = await this.scalar(n, "seed", n.seed);
        const u = randomFromSeed(seed);
        if (!n.randomInteger) return min + u * (max - min);
        const lo = Math.ceil(Math.min(min, max)), hi = Math.floor(Math.max(min, max));
        return Math.min(hi, lo + Math.floor(u * (hi - lo + 1)));
      }
      case "ADD":
      case "SUBTRACT":
      case "MULTIPLY":
      case "DIVIDE": {
        const a = await this.scalar(n, "a", 0);
        const b = await this.scalar(n, "b", n.value);
        return applyScalar(n.op, a, b, 0);
      }
      case "MATH": {
        const a = await this.scalar(n, "a", n.mathA);
        const b = await this.scalar(n, "b", n.value);
        const c = await this.scalar(n, "c", n.mathC);
        const out = applyScalar(n.math, a, b, c);
        return n.mathClamp ? Math.max(0, Math.min(1, out)) : out;
      }
      case "VECTOR_MATH": {
        const a = await this.vec3(n, "vector", n.vector);
        const b = await this.vec3(n, "other", n.otherVector);
        const c = await this.vec3(n, "third", n.thirdVector);
        const f = await this.scalar(n, "factor", n.value);
        return applyVector(n.vectorMath, a, b, c, f);
      }
      case "VECTOR_MEASURE": {
        const a = await this.vec3(n, "vector", n.vector);
        const b = n.vectorMeasure === "LENGTH" ? { x: 0, y: 0, z: 0 } : await this.vec3(n, "other", n.otherVector);
        return applyMeasure(n.vectorMeasure, a, b);
      }
      case "VECTOR":
        return {
          x: await this.scalar(n, "x", n.vector.x),
          y: await this.scalar(n, "y", n.vector.y),
          z: await this.scalar(n, "z", n.vector.z),
        };
      case "COMPONENT": {
        const v = await this.vec3(n, "vector", { x: 0, y: 0, z: 0 });
        const ax = Math.max(0, Math.min(2, await this.intNum(n, "axis", n.axis)));
        return ax === 0 ? v.x : ax === 1 ? v.y : v.z;
      }
      case "SEPARATE_XYZ":
        return this.vec3(n, "vector", n.vector);
      case "BOUNDS": {
        const b = (await this.geo(n, "geometry")).bounds();
        if (n.measure === "min") return { ...b.min };
        if (n.measure === "max") return { ...b.max };
        return { ...b.size };
      }
      case "BLOCK": {
        const st = String(await this.input(n, "block", () => n.block) || "minecraft:air");
        const sid = this.palette.idOf(st);
        result.put(packPos(0, 0, 0), sid);
        if (n.completeBeds || !n.singleDoorHalf || n.completeChests) {
          for (const ex of completeBlockEntries(st, n.completeBeds, !n.singleDoorHalf, n.completeChests)) {
            result.put(packPos(ex.dx, ex.dy, ex.dz), this.palette.idOf(ex.state));
          }
        }
        return result;
      }
      case "SHAPE": {
        const sz = await this.vec3i(n, "size", n.vector);
        const sx = Math.max(1, Math.min(256, sz.x));
        const sy = Math.max(1, Math.min(256, sz.y));
        const szz = Math.max(1, Math.min(256, sz.z));
        this.checkBudget(sx * sy * szz);
        const axis = Math.max(0, Math.min(2, await this.intNum(n, "axis", n.axis)));
        const thickness = await this.intNum(n, "thickness", n.thickness);
        const p1 = await this.intNum(n, "param1", n.param1);
        const p2 = await this.intNum(n, "param2", n.param2);
        const outline = String(await this.input(n, "block", () => n.block) ?? "");
        const fill = String(await this.input(n, "fill", () => n.fill) ?? "");
        const pal = this.palette;
        let lastStr = null, lastId = 0;
        generateShape({ type: n.shape, sizeX: sx, sizeY: sy, sizeZ: szz, axis, thickness, param1: p1, param2: p2, outline, fill }, (x, y, z, st) => {
          if (st !== lastStr) { lastStr = st; lastId = pal.idOf(st); }
          result.blocks.set(packPos(x, y, z), lastId);
        });
        return result;
      }
      case "TRANSFORM": {
        const src = await this.geo(n, "geometry");
        const rot = normalizeRot(
          await this.intNum(n, "turnsX", n.turnsX),
          await this.intNum(n, "turns", n.turns),
          await this.intNum(n, "turnsZ", n.turnsZ),
        );
        const off = await this.vec3i(n, "offset", n.vector);
        const pivot = resolvePivot(n, src, () => this.vec3(n, "pivot", n.pivot));
        const resolvedPivot = pivot instanceof Promise ? await pivot : pivot;
        this.overlay(result, src, off.x, off.y, off.z, null, rot, -1, resolvedPivot);
        return result;
      }
      case "ALIGN_TOP": {
        const asset = await this.geo(n, "asset");
        const support = await this.geo(n, "support");
        const a = asset.bounds(), b = support.bounds();
        const sideMap = {
          TOP: [1, true], BOTTOM: [1, false],
          EAST: [0, true], WEST: [0, false],
          SOUTH: [2, true], NORTH: [2, false],
        };
        const [ax, pos] = sideMap[n.alignmentSide] || [1, true];
        const axes = ["x", "y", "z"];
        const off = {
          x: b.min.x - a.min.x + floorDiv(b.size.x - a.size.x, 2),
          y: b.min.y - a.min.y + floorDiv(b.size.y - a.size.y, 2),
          z: b.min.z - a.min.z + floorDiv(b.size.z - a.size.z, 2),
        };
        const k = axes[ax];
        off[k] = pos ? (b.max[k] - a.min[k]) : (b.min[k] - a.max[k]);
        this.overlay(result, asset, off.x, off.y, off.z);
        return result;
      }
      case "MERGE": {
        const mask = n.inputs.mask ? await this.geo(n, "mask") : null;
        const includes = mask
          ? (x, y, z) => mask.blocks.has(packPos(x, y, z)) !== Boolean(n.invertMask)
          : null;
        if ((n.mergeInputs | 0) <= 0) {
          const lower = await this.geo(n, "lower");
          const upper = await this.geo(n, "upper");
          this.overlay(result, lower);
          this.overlay(result, upper, 0, 0, 0, includes);
        } else {
          for (let i = 0; i < n.mergeInputs; i++) {
            const key = `in${i}`;
            if (!n.inputs[key]) continue;
            const layer = await this.geo(n, key);
            this.overlay(result, layer, 0, 0, 0, i === 0 ? null : includes);
          }
        }
        return result;
      }
      case "CUT": {
        this.overlay(result, await this.geo(n, "geometry"));
        const cutter = await this.geo(n, "cutter");
        for (const k of cutter.blocks.keys()) result.erase(k);
        return result;
      }
      case "ARRAY": {
        const src = await this.geo(n, "geometry");
        const count = await this.intNum(n, "count", n.count);
        if (count < 0 || count > MAX_LIMIT) throw new Error(`Invalid array count ${count}`);
        this.checkBudget(Math.max(1, count * src.blocks.size));
        const step = await this.vec3i(n, "step", n.vector);
        for (let i = 0; i < count; i++) {
          this.overlay(result, src, step.x * i, step.y * i, step.z * i);
        }
        return result;
      }
      case "CLIP": {
        const src = await this.geo(n, "geometry");
        const centerOff = await this.vec3(n, "center", n.vector);
        let origin = centerOff;
        if (n.clipRelativeToBounds && src.blocks.size > 0) {
          const b = src.bounds();
          origin = {
            x: (b.min.x + b.max.x) * 0.5 + centerOff.x,
            y: (b.min.y + b.max.y) * 0.5 + centerOff.y,
            z: (b.min.z + b.max.z) * 0.5 + centerOff.z,
          };
        }
        const mode = n.clipMode || "AXES";
        let keep;
        if (mode === "AXES") {
          const sx = n.clipX || "OFF", sy = n.clipY || "KEEP_NEGATIVE", sz = n.clipZ || "OFF";
          keep = (x, y, z) => {
            if (sx === "KEEP_POSITIVE" && x + 0.5 < origin.x - 1e-9) return false;
            if (sx === "KEEP_NEGATIVE" && x + 0.5 > origin.x + 1e-9) return false;
            if (sy === "KEEP_POSITIVE" && y + 0.5 < origin.y - 1e-9) return false;
            if (sy === "KEEP_NEGATIVE" && y + 0.5 > origin.y + 1e-9) return false;
            if (sz === "KEEP_POSITIVE" && z + 0.5 < origin.z - 1e-9) return false;
            if (sz === "KEEP_NEGATIVE" && z + 0.5 > origin.z + 1e-9) return false;
            return true;
          };
        } else {
          const rawDir = await this.vec3(n, "direction", n.otherVector);
          const len = Math.hypot(rawDir.x, rawDir.y, rawDir.z);
          if (len < 1e-9) throw new Error("Clip direction cannot be zero");
          const dx = rawDir.x / len, dy = rawDir.y / len, dz = rawDir.z / len;
          const dist = await this.scalar(n, "distance", n.value);
          const keepPos = Boolean(n.clipKeepPositive);
          keep = (x, y, z) => {
            const signed = (x + 0.5 - origin.x) * dx + (y + 0.5 - origin.y) * dy + (z + 0.5 - origin.z) * dz - dist;
            return keepPos ? signed >= -1e-9 : signed <= 1e-9;
          };
        }
        this.overlay(result, src, 0, 0, 0, keep);
        return result;
      }
      case "MIRROR": {
        const src = await this.geo(n, "geometry");
        const axis = Math.max(0, Math.min(2, n.axis | 0));
        const usesPivot = n.usePivot || n.pivotCenter || Boolean(n.inputs.pivot) || Boolean(n.refs.pivot);
        let twice, offsetOne;
        if (usesPivot) {
          const pv = n.pivotCenter ? (resolvePivot(n, src, null)) : await this.vec3(n, "pivot", n.pivot);
          twice = Math.round(2 * (axis === 0 ? pv.x : axis === 1 ? pv.y : pv.z));
          offsetOne = false;
        } else {
          let max = -Infinity;
          for (const k of src.blocks.keys()) {
            const c = unpackPos(k)[axis];
            if (c > max) max = c;
          }
          if (!Number.isFinite(max)) for (const k of src.cuts) {
            const c = unpackPos(k)[axis];
            if (c > max) max = c;
          }
          if (!Number.isFinite(max)) return result;
          twice = n.atEdge ? (n.shareMiddle ? 2 * max + 1 : 2 * max + 2) : Math.round(2 * n.value);
          offsetOne = true;
        }
        if (n.keep) this.overlay(result, src);
        this.overlayMirror(result, src, axis, twice, offsetOne);
        return result;
      }
      case "GROUP": {
        const src = await this.geo(n, "geometry");
        this.overlay(result, src);
        const name = String(n.group || "").trim();
        if (!name) throw new Error("Name the group");
        const mask = n.inputs.mask ? await this.geo(n, "mask") : null;
        const share = (await this.scalar(n, "percent", n.value)) / 100;
        const seed = Math.round(await this.scalar(n, "seed", n.seed));
        const match = blockId(n.match);
        let lo = null, hi = null;
        if (n.useBox) {
          lo = {
            x: Math.min(Math.round(n.vector.x), Math.round(n.otherVector.x)),
            y: Math.min(Math.round(n.vector.y), Math.round(n.otherVector.y)),
            z: Math.min(Math.round(n.vector.z), Math.round(n.otherVector.z)),
          };
          hi = {
            x: Math.max(Math.round(n.vector.x), Math.round(n.otherVector.x)),
            y: Math.max(Math.round(n.vector.y), Math.round(n.otherVector.y)),
            z: Math.max(Math.round(n.vector.z), Math.round(n.otherVector.z)),
          };
        }
        const members = new Set();
        for (const [k, sid] of result.blocks) {
          if (match && match !== blockId(this.palette.stateOf(sid))) continue;
          if (lo || mask || share < 1) {
            const [x, y, z] = unpackPos(k);
            if (lo && (x < lo.x || y < lo.y || z < lo.z || x > hi.x || y > hi.y || z > hi.z)) continue;
            if (mask && !mask.blocks.has(k)) continue;
            if (share < 1 && chance(seed, x, y, z) >= share) continue;
          }
          members.add(k);
        }
        result.groups.set(name, members);
        return result;
      }
      case "BLAST": {
        const src = await this.geo(n, "geometry");
        this.overlay(result, src);
        const chosen = new Set(this.selectGroup(src, n.group));
        for (const k of Array.from(result.blocks.keys())) {
          if (chosen.has(k) !== Boolean(n.keepOnly)) result.del(k);
        }
        return result;
      }
      case "REPLACE": {
        const src = await this.geo(n, "geometry");
        this.overlay(result, src);
        const to = String(await this.input(n, "block", () => n.block) || "");
        const share = (await this.scalar(n, "percent", n.value)) / 100;
        if (share <= 0 || !to) return result;
        const seed = Math.round(await this.scalar(n, "seed", n.seed));
        const match = blockId(n.match);
        const cache = new Map();
        const keepProps = Boolean(n.keepProperties) && !to.includes("[");
        const directId = keepProps ? 0 : this.palette.idOf(blockId(to) ? (to.includes("[") ? to : blockId(to)) : to);
        for (const k of Array.from(this.selectGroup(src, n.group))) {
          const oldSid = result.blocks.get(k);
          if (oldSid === undefined) continue;
          const oldState = this.palette.stateOf(oldSid);
          if (match && match !== blockId(oldState)) continue;
          if (share < 1) {
            const [x, y, z] = unpackPos(k);
            if (chance(seed, x, y, z) >= share) continue;
          }
          let nextSid = directId;
          if (keepProps) {
            nextSid = cache.get(oldSid);
            if (nextSid === undefined) {
              nextSid = this.palette.idOf(withProperties(to, oldState));
              cache.set(oldSid, nextSid);
            }
          }
          result.putKeepGroups(k, nextSid);
        }
        return result;
      }
      case "SET_PROPERTY": {
        const src = await this.geo(n, "geometry");
        this.overlay(result, src);
        const target = String(await this.input(n, "block", () => n.block) || "");
        const props = String(n.properties || "");
        const match = blockId(n.match);
        const cache = new Map();
        for (const k of Array.from(this.selectGroup(src, n.group))) {
          const oldSid = result.blocks.get(k);
          if (oldSid === undefined) continue;
          const oldState = this.palette.stateOf(oldSid);
          if (match && match !== blockId(oldState)) continue;
          let nextSid = cache.get(oldSid);
          if (nextSid === undefined) {
            nextSid = this.palette.idOf(setProperties(oldState, target, props, Boolean(n.keepProperties)));
            cache.set(oldSid, nextSid);
          }
          result.putKeepGroups(k, nextSid);
        }
        return result;
      }
      case "SHELL": {
        const src = await this.geo(n, "geometry");
        this.overlay(result, src);
        const thick = Math.max(1, Math.min(256, await this.intNum(n, "thickness", n.thickness)));
        if (result.blocks.size === 0) return result;
        const dirs = n.perLayer ? [[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]] : [[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,1,0],[0,-1,0]];
        if (!n.fillInside) {
          const depth = new Map();
          const q = [];
          for (const k of result.blocks.keys()) {
            const [x, y, z] = unpackPos(k);
            for (const [dx, dy, dz] of dirs) {
              if (!result.blocks.has(packPos(x + dx, y + dy, z + dz))) { depth.set(k, 0); q.push(k); break; }
            }
          }
          for (let qi = 0; qi < q.length; qi++) {
            const k = q[qi], d = depth.get(k);
            if (d + 1 >= thick) continue;
            const [x, y, z] = unpackPos(k);
            for (const [dx, dy, dz] of dirs) {
              const nk = packPos(x + dx, y + dy, z + dz);
              if (result.blocks.has(nk) && !depth.has(nk)) { depth.set(nk, d + 1); q.push(nk); }
            }
          }
          for (const k of Array.from(result.blocks.keys())) if (!depth.has(k)) result.del(k);
        }
        return result;
      }
      case "PYTHON": {
        if (!this.pythonRunner) {
          throw new Error("This asset uses Python nodes — loading Python runtime…");
        }
        const first = await this.geo(n, "geometry");
        const second = await this.geo(n, "geometry2");
        const resolvedSeed = Object.prototype.hasOwnProperty.call(this.overrides, `${n.id}::seed`)
          ? Math.round(Number(this.overrides[`${n.id}::seed`]))
          : await this.intNum(n, "seed", n.seed);
        const a = await this.scalar(n, "a", n.mathA);
        const b = await this.scalar(n, "b", n.value);
        const c = await this.scalar(n, "c", n.mathC);
        const pyParams = parsePyParams(n.code);
        const extra = {};
        for (const p of pyParams) {
          const ovKey = `${n.id}::py::${p.name}`;
          if (Object.prototype.hasOwnProperty.call(this.overrides, ovKey)) {
            const v = this.overrides[ovKey];
            if (p.type === "BLOCK") extra[p.name] = String(v ?? "");
            else if (p.type === "BOOL") extra[p.name] = Boolean(v);
            else if (p.type === "CHOICE" || p.type === "INT") extra[p.name] = Math.round(Number(v) || 0);
            else extra[p.name] = Number(v) || 0;
          } else if (p.type === "BLOCK") {
            extra[p.name] = String(await this.input(n, p.name, () => n.pyParams?.[p.name] ?? p.defaultValue) ?? "");
          } else {
            const def = pyParamDouble(p, n.pyParams?.[p.name]);
            const v = await this.scalar(n, p.name, def);
            extra[p.name] = p.type === "BOOL" ? (v !== 0) : (p.type === "INT" || p.type === "CHOICE" ? Math.round(v) : v);
          }
        }
        const consumerAnalysis = analyzePythonConsumers(this.graph, n, this.displayId);
        return this.pythonRunner({
          code: n.code || "",
          geo1: first,
          geo2: second,
          palette: this.palette,
          a, b, c, seed: resolvedSeed,
          params: extra,
          nodeName: n.name,
          trackGroups: consumerAnalysis.needsGroups,
          exportJs: consumerAnalysis.needsJsExport,
        });
      }
      case "OUTPUT":
        return this.geo(n, "geometry");
      default:
        // Gracefully pass through geometry for annotation/guide/handle nodes
        if (n.inputs.geometry) return this.geo(n, "geometry");
        return result;
    }
  }
}

export async function evaluateGraph(graph, options = {}) {
  const target = options.displayId || graph.output;
  const ev = new GraphEvaluator(graph, options);
  const geo = await ev.evaluate(target);
  return { geometry: geo, palette: ev.palette, bounds: geo.bounds() };
}

export function isAirId(palette, sid) {
  return sid === 0 || isAir(palette.stateOf(sid));
}

// Check if a Python node's output groups are ever read (by itself or downstream), and whether JS export is needed.
function analyzePythonConsumers(graph, node, displayId) {
  const nodeId = node.id;
  let needsGroups = Boolean(node.code && /\.(group|groups)\s*\(/.test(node.code));
  let needsJsExport = nodeId === displayId;
  let hasConsumer = false;
  for (const m of graph.nodes) {
    let uses = false;
    for (const w of Object.values(m.inputs || {})) {
      if (sourceId(w) === nodeId) { uses = true; break; }
    }
    if (!uses) continue;
    hasConsumer = true;
    if (m.op === "PYTHON") {
      if (m.code && /\.(group|groups)\s*\(/.test(m.code)) needsGroups = true;
    } else if (m.op === "OUTPUT") {
      needsJsExport = true;
    } else {
      needsJsExport = true;
      if (m.op === "GROUP" || m.op === "BLAST" || m.op === "REPLACE" || m.op === "SET_PROPERTY") {
        needsGroups = true;
      }
    }
  }
  if (!hasConsumer) needsJsExport = true;
  return { needsGroups, needsJsExport };
}
